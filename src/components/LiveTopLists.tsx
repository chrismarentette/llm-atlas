import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Download,
  ExternalLink,
  RefreshCw,
  X,
} from 'lucide-react';
import { ACTIVE_ENGINES } from '../data/enginesAndHardware';
import { CONTEXT_OPTIONS, HARDWARE_TARGETS, KV_QUANT_PRESETS, QUANT_PRESETS } from '../data/moeAtlas';
import { IS_STATIC_BUILD } from '../utils/runtime';
import veracityMeta from '../../data/veracity.json';
import type {
  CuratedModel,
  HardwareId,
  HardwarePreset,
  HardwareTarget,
  HfConfigPayload,
  KvQuantId,
  LiveCatalogPayload,
  OpenRouterEndpointsPayload,
  QuantId,
  UnifiedModelRow,
} from '../types/atlas';
import {
  formatDerivationLine,
  needsOriginCallout,
  ORIGIN_BADGE_STYLES,
  ORIGIN_LABELS,
  ORIGIN_SHORT_LABELS,
} from '../utils/derivation';
import {
  buildUnifiedCatalog,
  estimateQuantMemory,
  exportRowsToCsv,
  formatCompactNumber,
  formatContext,
  formatParams,
  formatPrice,
  getHardwareTarget,
  getQuantPreset,
  safeExternalHref,
} from '../utils/quantMath';
import {
  CollapseButton,
  GlossaryTrigger,
  Hint,
  MoreDetail,
  WhyCompared,
  useSectionOpen,
} from './ProgressiveDisclosure';
import { OriginIcon } from './AtlasIcons';
import {
  buildAtlasHref,
  extractBaseQueryToken,
  isPlainLeftClick,
  resolveLineageForFamily,
  type AtlasLinkTarget,
} from '../utils/atlasLinks';
import { matchFuzzyQuery, parseSearchQuery } from '../utils/fuzzySearch';
import { SmartSearchBar } from './SmartSearchBar';

type LensId = 'all' | 'moe' | 'downloads' | 'value' | 'context' | 'local' | 'families';
type SortKey = 'name' | 'params' | 'active' | 'context' | 'price' | 'downloads' | 'vram' | 'tps';

interface LiveTopListsProps {
  curatedModels: CuratedModel[];
  onOpenCuratedManager: () => void;
  onPromoteLiveModel: (row: UnifiedModelRow) => void;
  liveData: LiveCatalogPayload | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  quantId: QuantId;
  onChangeQuant: (id: QuantId) => void;
  contextLength: number;
  onChangeContext: (ctx: number) => void;
  hardwareId: HardwareId;
  onChangeHardware: (hw: HardwareId) => void;
  engineId: string;
  onChangeEngine: (engineId: string) => void;
  enableSpeculative: boolean;
  customEngineMultipliers: Record<string, number>;
  customHwUtil: Record<string, number>;
  customHardwareProfiles: HardwareTarget[];
  hardwarePresets: HardwarePreset[];
  activeHardwarePresetId: string | null;
  onApplyHardwarePreset: (preset: HardwarePreset) => void;
  onOpenEnginesTab: () => void;
  onInspectCurated: (curatedId: string) => void;
  onNavigate?: (target: AtlasLinkTarget) => void;
  linkSeed?: { nonce: number; target: AtlasLinkTarget } | null;
}

const LENS_TABS: Array<{ id: LensId; label: string }> = [
  { id: 'all', label: 'All Models' },
  { id: 'moe', label: 'MoE & Sparse' },
  { id: 'downloads', label: 'Top Downloads' },
  { id: 'value', label: 'Best Value' },
  { id: 'context', label: 'Longest Context' },
  { id: 'local', label: 'Best Local Fit' },
  { id: 'families', label: 'Family Summary' },
];

export const LiveTopLists: React.FC<LiveTopListsProps> = ({
  curatedModels,
  onOpenCuratedManager,
  onPromoteLiveModel,
  liveData,
  isLoading,
  error,
  onRefresh,
  quantId,
  onChangeQuant,
  contextLength,
  onChangeContext,
  hardwareId,
  onChangeHardware,
  engineId,
  onChangeEngine,
  enableSpeculative,
  customEngineMultipliers,
  customHwUtil,
  customHardwareProfiles,
  hardwarePresets,
  activeHardwarePresetId,
  onApplyHardwarePreset,
  onOpenEnginesTab,
  onInspectCurated,
  onNavigate,
  linkSeed,
}) => {
  const [lens, setLens] = useState<LensId>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'curated' | 'openrouter' | 'huggingface'>('all');
  const [familyFilter, setFamilyFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('downloads');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [famSortKey, setFamSortKey] = useState<'default' | 'family' | 'totalModels' | 'moeCount' | 'downloads' | 'avgPrice'>('default');
  const [famSortDir, setFamSortDir] = useState<'asc' | 'desc'>('desc');
  const [activeRow, setActiveRow] = useState<UnifiedModelRow | null>(null);
  const workbenchOpen = useSectionOpen('live-workbench');
  const chartsOpen = useSectionOpen('live-charts');
  const tableOpen = useSectionOpen('live-table');
  const [drawerKvQuant, setDrawerKvQuant] = useState<KvQuantId>('q8_0');

  useEffect(() => {
    if (!linkSeed) return;
    const t = linkSeed.target;
    if (t.q !== undefined) setSearchQuery(t.q);
    if (t.family !== undefined) setFamilyFilter(t.family || 'All');
    if (t.source !== undefined) {
      const s = t.source as 'all' | 'curated' | 'openrouter' | 'huggingface';
      if (['all', 'curated', 'openrouter', 'huggingface'].includes(s)) setSourceFilter(s);
    }
  }, [linkSeed]);
  const [hfConfigState, setHfConfigState] = useState<{
    repo: string | null;
    loading: boolean;
    error: string | null;
    data: HfConfigPayload | null;
  }>({ repo: null, loading: false, error: null, data: null });
  const [orEndpointsState, setOrEndpointsState] = useState<{
    id: string | null;
    loading: boolean;
    error: string | null;
    data: OpenRouterEndpointsPayload | null;
  }>({ id: null, loading: false, error: null, data: null });

  const loadHfConfig = async (repo: string) => {
    if (IS_STATIC_BUILD) {
      setHfConfigState({
        repo,
        loading: false,
        error: 'Live config.json inspection requires running the local Node server (npm run dev).',
        data: null,
      });
      return;
    }
    setHfConfigState({ repo, loading: true, error: null, data: null });
    try {
      const res = await fetch(`/api/hf/config?repo=${encodeURIComponent(repo)}`);
      const json = await res.json();
      if (!res.ok) {
        setHfConfigState({
          repo,
          loading: false,
          error: typeof json?.error === 'string' ? json.error : 'config.json unavailable.',
          data: null,
        });
        return;
      }
      setHfConfigState({ repo, loading: false, error: null, data: json as HfConfigPayload });
    } catch {
      setHfConfigState({ repo, loading: false, error: 'Could not reach config.json endpoint.', data: null });
    }
  };

  const loadOrEndpoints = async (id: string) => {
    if (IS_STATIC_BUILD) {
      setOrEndpointsState({
        id,
        loading: false,
        error: 'Live provider endpoint inspection requires running the local Node server (npm run dev).',
        data: null,
      });
      return;
    }
    setOrEndpointsState({ id, loading: true, error: null, data: null });
    try {
      const res = await fetch(`/api/openrouter/endpoints?id=${encodeURIComponent(id)}`);
      const json = await res.json();
      if (!res.ok) {
        setOrEndpointsState({
          id,
          loading: false,
          error: typeof json?.error === 'string' ? json.error : 'Provider endpoints unavailable.',
          data: null,
        });
        return;
      }
      setOrEndpointsState({ id, loading: false, error: null, data: json as OpenRouterEndpointsPayload });
    } catch {
      setOrEndpointsState({
        id,
        loading: false,
        error: 'Could not reach OpenRouter endpoints.',
        data: null,
      });
    }
  };

  const quant = getQuantPreset(quantId);
  const hw = getHardwareTarget(hardwareId, customHardwareProfiles);

  const unifiedRows = useMemo(
    () =>
      buildUnifiedCatalog(curatedModels, liveData, quantId, contextLength, hardwareId, {
        engineId,
        enableSpeculative,
        customEngineMultipliers,
        customHwUtil,
        customHardwareProfiles,
      }),
    [
      curatedModels,
      liveData,
      quantId,
      contextLength,
      hardwareId,
      engineId,
      enableSpeculative,
      customEngineMultipliers,
      customHwUtil,
      customHardwareProfiles,
    ]
  );

  const availableFamilies = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of unifiedRows) {
      counts.set(r.family, (counts.get(r.family) ?? 0) + 1);
    }
    return [
      'All',
      ...Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([f]) => f),
    ];
  }, [unifiedRows]);

  const handleSelectLens = (next: LensId) => {
    setLens(next);
    if (next === 'downloads') {
      setSortKey('downloads');
      setSortDir('desc');
    } else if (next === 'value') {
      setSortKey('price');
      setSortDir('asc');
    } else if (next === 'context') {
      setSortKey('context');
      setSortDir('desc');
    } else if (next === 'local') {
      setSortKey('vram');
      setSortDir('asc');
    } else if (next === 'moe') {
      setSortKey('active');
      setSortDir('asc');
    }
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'price' || key === 'vram' ? 'asc' : 'desc');
    }
  };

  const parsedQuery = useMemo(() => parseSearchQuery(searchQuery), [searchQuery]);
  const hasSearchQuery = parsedQuery.includes.length > 0 || parsedQuery.excludes.length > 0;

  const filteredRows = useMemo(() => {
    const scores = new Map<string, number>();
    let list = unifiedRows.filter((r) => {
      if (sourceFilter === 'curated' && r.originType !== 'curated' && r.originType !== 'curated+live') return false;
      if (sourceFilter === 'openrouter' && !r.openrouterUrl && r.originType !== 'openrouter') return false;
      if (sourceFilter === 'huggingface' && !r.huggingfaceUrl && r.originType !== 'huggingface') return false;
      if (familyFilter !== 'All' && r.family !== familyFilter) return false;
      if (hasSearchQuery) {
        const fitText = r.quantEstimate
          ? `${r.quantEstimate.fit} ${r.quantEstimate.fit === 'Multi-GPU' ? 'high-ram cloud' : 'local'}`
          : 'api-only';
        const res = matchFuzzyQuery(parsedQuery, {
          primary: `${r.displayName} ${r.openrouterId ?? ''} ${r.huggingfaceId ?? ''}`,
          text: [
            r.family,
            r.provider ?? '',
            r.formats.join(' '),
            r.license ?? '',
            r.licenseNote ?? '',
            ORIGIN_LABELS[r.derivation.kind],
            ORIGIN_SHORT_LABELS[r.derivation.kind],
            r.derivation.baseModel ?? '',
            r.derivation.baseMaker ?? '',
            r.derivation.note ?? '',
            r.isMoE ? 'moe sparse' : 'dense',
            fitText,
            r.originType,
          ].join(' '),
          fields: {
            family: r.family,
            maker: `${r.provider ?? ''} ${r.derivation.baseMaker ?? ''}`,
            provider: r.provider ?? '',
            origin: `${r.derivation.kind} ${ORIGIN_LABELS[r.derivation.kind]} ${ORIGIN_SHORT_LABELS[r.derivation.kind]} ${needsOriginCallout(r.derivation) ? 'derived' : 'original'}`,
            base: `${r.derivation.baseModel ?? ''} ${r.derivation.baseMaker ?? ''}`,
            format: r.formats.join(' '),
            formats: r.formats.join(' '),
            source: r.originType,
            fit: fitText,
            license: `${r.license ?? ''} ${r.licenseNote ?? ''}`,
            type: r.isMoE ? 'moe sparse' : 'dense',
          },
        });
        if (!res.matched) return false;
        scores.set(r.key, res.score);
      }

      if (lens === 'moe' && !r.isMoE) return false;
      if (lens === 'downloads' && (!r.downloads || r.downloads <= 0)) return false;
      if (lens === 'value' && (r.blendedPricePerM === null || r.blendedPricePerM <= 0)) return false;
      if (lens === 'context' && !r.contextLength) return false;
      if (lens === 'local' && (!r.quantEstimate || r.quantEstimate.fit === 'Multi-GPU')) return false;

      return true;
    });

    const getVal = (r: UnifiedModelRow): number | string | null => {
      switch (sortKey) {
        case 'name':
          return r.displayName.toLowerCase();
        case 'params':
          return r.totalB;
        case 'active':
          return r.activeB;
        case 'context':
          return r.contextLength;
        case 'price':
          return r.blendedPricePerM;
        case 'downloads':
          return r.downloads;
        case 'vram':
          return r.quantEstimate?.totalVramGb ?? null;
        case 'tps':
          return r.quantEstimate?.estTokensPerSec ?? null;
      }
    };

    list = [...list].sort((a, b) => {
      if (hasSearchQuery) {
        const sa = scores.get(a.key) ?? 0;
        const sb = scores.get(b.key) ?? 0;
        if (Math.abs(sb - sa) >= 12) return sb - sa;
      }
      const va = getVal(a);
      const vb = getVal(b);
      if (va === null && vb === null) return a.displayName.localeCompare(b.displayName);
      if (va === null) return 1;
      if (vb === null) return -1;
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      return sortDir === 'asc' ? Number(va) - Number(vb) : Number(vb) - Number(va);
    });

    return list;
  }, [unifiedRows, sourceFilter, familyFilter, hasSearchQuery, parsedQuery, lens, sortKey, sortDir]);

  const displayedRows = filteredRows.slice(0, 80);

  // Aggregated Family Stats (combining live + curated counts)
  const familyChartData = useMemo(() => {
    const map = new Map<
      string,
      { family: string; totalModels: number; moeCount: number; downloads: number; avgPrice: number | null; prices: number[] }
    >();
    for (const r of unifiedRows) {
      const e = map.get(r.family) ?? {
        family: r.family,
        totalModels: 0,
        moeCount: 0,
        downloads: 0,
        avgPrice: null,
        prices: [],
      };
      e.totalModels += 1;
      if (r.isMoE) e.moeCount += 1;
      if (r.downloads) e.downloads += r.downloads;
      if (r.blendedPricePerM !== null && r.blendedPricePerM > 0) e.prices.push(r.blendedPricePerM);
      map.set(r.family, e);
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        avgPrice:
          item.prices.length > 0
            ? Number((item.prices.reduce((a, b) => a + b, 0) / item.prices.length).toFixed(3))
            : null,
      }))
      .sort((a, b) => b.downloads + b.totalModels * 400_000 - (a.downloads + a.totalModels * 400_000))
      .slice(0, 10);
  }, [unifiedRows]);

  const maxFamilyMetric = Math.max(
    1,
    ...familyChartData.map((f) => (f.downloads > 0 ? f.downloads : f.totalModels))
  );

  const formatChartData = useMemo(() => {
    if (liveData?.formatStats?.length) {
      return liveData.formatStats.slice(0, 8);
    }
    const map = new Map<string, number>();
    for (const r of unifiedRows) {
      for (const fmt of r.formats) {
        map.set(fmt, (map.get(fmt) ?? 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([format, count]) => ({ format, count, totalDownloads: 0 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [liveData, unifiedRows]);

  const maxFormatCount = Math.max(1, ...formatChartData.map((f) => f.count));

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1" aria-hidden="true" />
    );
  };

  const renderFitLabel = (fit: 'Fits GPU' | 'Fits w/ Offload' | 'Multi-GPU') => {
    if (fit === 'Fits GPU') {
      return <span className="text-good-ink font-medium">● Fits GPU</span>;
    }
    if (fit === 'Fits w/ Offload') {
      return <span className="text-warn-ink font-medium">◐ Offload</span>;
    }
    return <span className="text-ink-muted">▲ High-RAM / Multi-GPU</span>;
  };

  const fetchedLabel = liveData?.fetchedAt
    ? `${new Date(liveData.fetchedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC`
    : null;
  const veracityLabel = veracityMeta?.lastCheckedAt
    ? `${new Date(veracityMeta.lastCheckedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC`
    : 'not recorded';

  return (
    <div className="space-y-6">
      {/* Live Sync Banner */}
      <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>OpenRouter: {liveData?.sources.openrouter.ok ? `${liveData.sources.openrouter.count} live` : 'Pending / Baseline'}</span>
            <span aria-hidden="true">·</span>
            <span>Hugging Face: {liveData?.sources.huggingface.ok ? `${liveData.sources.huggingface.count} live` : 'Pending / Baseline'}</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onOpenCuratedManager}
              className="hover:text-lapis underline decoration-border-strong underline-offset-2 cursor-pointer"
            >
              Curated List: {curatedModels.length} models (Edit)
            </button>
            {fetchedLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{IS_STATIC_BUILD ? 'Snapshot' : 'Synced'} {fetchedLabel}</span>
              </>
            )}
          </div>
          <h2 className="font-serif text-xl sm:text-2xl font-medium text-ink tracking-tight">
            Live Top Lists &amp; Quantization Workbench
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportRowsToCsv(filteredRows, quant.label)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading || IS_STATIC_BUILD}
            title={IS_STATIC_BUILD ? 'Static site refreshes weekly; run the local Node server (npm run dev / npm start) for on-demand live sync.' : 'Refresh live OpenRouter & Hugging Face catalogs'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-lapis text-white text-xs font-medium hover:bg-lapis-hover disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {IS_STATIC_BUILD ? 'Server Required for Live Sync' : isLoading ? 'Syncing…' : 'Refresh Live'}
          </button>
        </div>
      </div>

      {IS_STATIC_BUILD && (
        <div className="bg-canvas border border-border-hairline rounded-lg px-4 py-2.5 text-xs text-ink-secondary">
          Running in <strong>Static / Offline Edition</strong>. Live catalog rows come from the most recent <strong>weekly snapshot</strong> (refreshed Sundays 06:17 UTC; no visitor API calls), with the curated baseline as fallback. Last veracity checked: <strong>{veracityLabel}</strong> (see <code className="font-mono text-[11px]">docs/VERACITY.md</code>). Run <code className="font-mono text-[11px]">npm install &amp;&amp; npm run dev</code> locally for on-demand OpenRouter &amp; Hugging Face syncs.
        </div>
      )}

      {/* Inline Error Notice (keeps curated baseline usable) */}
      {error && (
        <div
          role="alert"
          className="bg-warn-bg border border-warn-border rounded-lg px-4 py-3 text-xs text-warn-ink flex flex-wrap items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="font-semibold underline hover:text-warn-ink-strong cursor-pointer"
          >
            Retry sync
          </button>
        </div>
      )}

      {/* Global Quantization, Hardware & Engine Estimator Bar */}
      <div className={`bg-surface border border-border-hairline rounded-xl p-4 sm:p-5 ${workbenchOpen ? 'space-y-4' : ''}`}>
        <div className={`flex flex-wrap items-center justify-between gap-2 ${workbenchOpen ? 'pb-3 border-b border-border-hairline' : ''}`}>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-ink-muted">Saved rigs: <Hint termKey="local-fit" /></span>
            {hardwarePresets.length === 0 ? (
              <span className="text-ink-secondary">
                Using universal baseline ({hw.shortLabel})
              </span>
            ) : (
              hardwarePresets.map((preset) => {
                const isActive = activeHardwarePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onApplyHardwarePreset(preset)}
                    className={`px-2.5 py-1 rounded-md border text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-lapis-soft border-lapis text-ink font-medium'
                        : 'bg-canvas border-border-hairline text-ink-secondary hover:border-border-strong hover:text-ink'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenEnginesTab}
              className="text-xs font-medium text-lapis hover:underline cursor-pointer whitespace-nowrap"
            >
              {hardwarePresets.length === 0 ? '+ Save your hardware preset' : 'Manage presets & rigs'}
            </button>
            <CollapseButton id="live-workbench" label="quantization workbench" />
          </div>
        </div>

        {workbenchOpen && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="wb-quant" className="block text-xs text-ink-muted mb-1.5">
              <GlossaryTrigger termKey="quants">Quantization Precision</GlossaryTrigger>
            </label>
            <select
              id="wb-quant"
              value={quantId}
              onChange={(e) => onChangeQuant(e.target.value as QuantId)}
              className="w-full bg-canvas border border-border-hairline rounded-lg px-3 py-2 text-xs font-mono text-ink focus:border-lapis focus:outline-none"
            >
              {QUANT_PRESETS.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label} ({q.bitsPerWeight} bpw)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="wb-context" className="block text-xs text-ink-muted mb-1.5">
              <GlossaryTrigger termKey="context-window">Target Context Window</GlossaryTrigger>
            </label>
            <select
              id="wb-context"
              value={contextLength}
              onChange={(e) => onChangeContext(Number(e.target.value))}
              className="w-full bg-canvas border border-border-hairline rounded-lg px-3 py-2 text-xs font-mono text-ink focus:border-lapis focus:outline-none"
            >
              {CONTEXT_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label} tokens
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="wb-hardware" className="block text-xs text-ink-muted mb-1.5">
              Target Hardware
            </label>
            <select
              id="wb-hardware"
              value={hardwareId}
              onChange={(e) => onChangeHardware(e.target.value as HardwareId)}
              className="w-full bg-canvas border border-border-hairline rounded-lg px-3 py-2 text-xs font-mono text-ink focus:border-lapis focus:outline-none"
            >
              {customHardwareProfiles.length > 0 && (
                <optgroup label="My Custom Rigs">
                  {customHardwareProfiles.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.label} · {h.bandwidthGbps} GB/s
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Reference Hardware Index">
                {HARDWARE_TARGETS.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label} · {h.bandwidthGbps} GB/s
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div>
            <label htmlFor="wb-engine" className="block text-xs text-ink-muted mb-1.5 inline-flex items-center gap-1">
              Inference Engine (Tok/s Index) <Hint termKey="tok-s" />
            </label>
            <select
              id="wb-engine"
              value={engineId}
              onChange={(e) => onChangeEngine(e.target.value)}
              className="w-full bg-canvas border border-border-hairline rounded-lg px-3 py-2 text-xs font-mono text-ink focus:border-lapis focus:outline-none"
            >
              {ACTIVE_ENGINES.map((eng) => (
                <option key={eng.id} value={eng.id}>
                  {eng.name} ({(customEngineMultipliers[eng.id] ?? eng.defaultMultiplier).toFixed(2)}×)
                </option>
              ))}
            </select>
          </div>
        </div>
        )}
      </div>

      {/* Family & Format Overview Charts */}
      {chartsOpen ? (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <figure className="lg:col-span-7 bg-surface border border-border-hairline rounded-xl p-5">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h3 className="font-serif text-base font-medium text-ink">
              Model Family Distribution
            </h3>
            <span className="flex items-center gap-1 font-mono text-[11px] text-ink-muted">
              {liveData?.sources.huggingface.ok ? 'HF downloads & counts' : 'Curated catalog counts'}
              <CollapseButton id="live-charts" label="overview charts" />
            </span>
          </div>
          <div className="space-y-2.5">
            {familyChartData.map((f) => {
              const metric = f.downloads > 0 ? f.downloads : f.totalModels;
              const pct = Math.max(4, Math.round((metric / maxFamilyMetric) * 100));
              return (
                <button
                  key={f.family}
                  type="button"
                  onClick={() => setFamilyFilter(familyFilter === f.family ? 'All' : f.family)}
                  className={`w-full text-left grid grid-cols-12 items-center gap-3 py-1 px-1.5 rounded hover:bg-canvas transition-colors cursor-pointer ${
                    familyFilter === f.family ? 'bg-lapis-soft/60' : ''
                  }`}
                >
                  <span className="col-span-3 text-xs font-medium text-ink truncate">{f.family}</span>
                  <div className="col-span-6 h-2 bg-surface-muted rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: familyFilter === f.family ? 'var(--color-lapis)' : 'var(--color-ink-secondary)',
                      }}
                    />
                  </div>
                  <span className="col-span-3 text-right font-mono text-[11px] text-ink-secondary tabular-nums whitespace-nowrap">
                    {f.downloads > 0 ? `${formatCompactNumber(f.downloads)} dl` : `${f.totalModels} models`}
                  </span>
                </button>
              );
            })}
          </div>
        </figure>

        <figure className="lg:col-span-5 bg-surface border border-border-hairline rounded-xl p-5">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h3 className="font-serif text-base font-medium text-ink">Weight &amp; Quant Formats</h3>
            <span className="font-mono text-[11px] text-ink-muted">Repo prevalence</span>
          </div>
          <div className="space-y-2.5">
            {formatChartData.map((fmt) => {
              const pct = Math.max(5, Math.round((fmt.count / maxFormatCount) * 100));
              return (
                <div key={fmt.format} className="grid grid-cols-12 items-center gap-3 py-0.5">
                  <span className="col-span-4 font-mono text-xs text-ink truncate">{fmt.format}</span>
                  <div className="col-span-6 h-2 bg-surface-muted rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-lapis/80"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="col-span-2 text-right font-mono text-[11px] text-ink-secondary tabular-nums">
                    {fmt.count}
                  </span>
                </div>
              );
            })}
          </div>
          <figcaption className="mt-4 pt-3 border-t border-border-hairline text-[11px] text-ink-muted">
            Click any family bar on the left to filter the table below. Tok/s figures are bandwidth-bound decode
            proxies using active parameters and {hw.bandwidthGbps} GB/s memory bandwidth.
          </figcaption>
        </figure>
      </div>
      ) : (
        <div className="bg-surface border border-border-hairline rounded-xl px-5 py-3 flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-2 min-w-0">
            <h3 className="font-serif text-base font-medium text-ink">
              Model Family Distribution &amp; Weight Formats
            </h3>
            <span className="font-mono text-[11px] text-ink-muted">
              {liveData?.sources.huggingface.ok ? 'HF downloads & repo formats' : 'Curated catalog counts'}
            </span>
          </div>
          <CollapseButton id="live-charts" label="overview charts" />
        </div>
      )}

      {/* Lens Switcher + Search/Source Filters */}
      <div className="bg-surface border border-border-hairline rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-surface-muted rounded-lg" role="tablist">
            {LENS_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={lens === t.id}
                onClick={() => handleSelectLens(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-all ${
                  lens === t.id ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
            <CollapseButton id="live-table" label="model table" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by data source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as typeof sourceFilter)}
              className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
            >
              <option value="all">All Sources</option>
              <option value="curated">Curated Atlas</option>
              <option value="openrouter">OpenRouter Live</option>
              <option value="huggingface">Hugging Face Live</option>
            </select>

            <select
              aria-label="Filter by family"
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value)}
              className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
            >
              {availableFamilies.map((f) => (
                <option key={f} value={f}>
                  {f === 'All' ? 'All Families' : f}
                </option>
              ))}
            </select>
          </div>
        </div>

        {tableOpen && (
          <>
            <SmartSearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              ariaLabel="Search live top lists with fuzzy and exclusion operators"
              placeholder="Fuzzy search or reject: e.g. orntih, -closed, -quant, origin:derived, format:gguf…"
              quickChips={[
                { label: '-closed', token: '-closed', tone: 'exclude' },
                { label: '-quant', token: '-quant', tone: 'exclude' },
                { label: 'origin:derived', token: 'origin:derived', tone: 'include' },
                { label: 'fit:local', token: 'fit:local', tone: 'include' },
                { label: 'format:gguf', token: 'format:gguf', tone: 'include' },
              ]}
              syntaxExamples={[
                'deepsek (fuzzy)',
                'origin:derived -quant',
                'fit:local format:gguf',
                'qwen OR mistral',
                'base:qwen3.8-27b',
              ]}
            />
            <WhyCompared>
              Lenses re-rank the same live + curated catalog by a single concern — sparse architecture, popularity, price,
              context length, or local fit — so pick the lens that matches your decision. The selected quant/hardware
              settings apply to every VRAM and tok/s estimate.
            </WhyCompared>
          </>
        )}
      </div>

      {/* Main Comparative Table or Family Summary Table */}
      {tableOpen && (lens === 'families' ? (
        (() => {
          const toggleFamSort = (key: 'family' | 'totalModels' | 'moeCount' | 'downloads' | 'avgPrice') => {
            if (famSortKey === key) {
              setFamSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
            } else {
              setFamSortKey(key);
              setFamSortDir(key === 'family' || key === 'avgPrice' ? 'asc' : 'desc');
            }
          };
          const famSortIcon = (key: 'family' | 'totalModels' | 'moeCount' | 'downloads' | 'avgPrice') =>
            famSortKey !== key ? null : famSortDir === 'asc' ? (
              <ArrowUp className="w-3 h-3 inline ml-1" aria-hidden="true" />
            ) : (
              <ArrowDown className="w-3 h-3 inline ml-1" aria-hidden="true" />
            );
          const sortedFamilies =
            famSortKey === 'default'
              ? familyChartData
              : [...familyChartData].sort((a, b) => {
                  if (famSortKey === 'family') {
                    const cmp = a.family.localeCompare(b.family);
                    return famSortDir === 'asc' ? cmp : -cmp;
                  }
                  const va = a[famSortKey];
                  const vb = b[famSortKey];
                  if (va === null && vb === null) return a.family.localeCompare(b.family);
                  if (va === null) return 1;
                  if (vb === null) return -1;
                  return famSortDir === 'asc' ? va - vb : vb - va;
                });
          return (
        <section className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="border-b border-border-hairline bg-canvas/80 text-[11px] font-semibold text-ink-muted select-none">
                  <th className="py-3 px-5 cursor-pointer hover:text-ink" aria-sort={famSortKey === 'family' ? (famSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleFamSort('family')}>Family{famSortIcon('family')}</th>
                  <th className="py-3 px-4 text-right cursor-pointer hover:text-ink" aria-sort={famSortKey === 'totalModels' ? (famSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleFamSort('totalModels')}>Total Models{famSortIcon('totalModels')}</th>
                  <th className="py-3 px-4 text-right cursor-pointer hover:text-ink" aria-sort={famSortKey === 'moeCount' ? (famSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleFamSort('moeCount')}>MoE / Sparse{famSortIcon('moeCount')}</th>
                  <th className="py-3 px-4 text-right cursor-pointer hover:text-ink" aria-sort={famSortKey === 'downloads' ? (famSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleFamSort('downloads')}>HF Downloads{famSortIcon('downloads')}</th>
                  <th className="py-3 px-5 text-right cursor-pointer hover:text-ink" aria-sort={famSortKey === 'avgPrice' ? (famSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleFamSort('avgPrice')}>Avg Blended $/1M{famSortIcon('avgPrice')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {sortedFamilies.map((f) => (
                  <tr
                    key={f.family}
                    onClick={() => {
                      setFamilyFilter(f.family);
                      setLens('moe');
                    }}
                    className="hover:bg-canvas/80 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-5 font-semibold text-ink">{f.family}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-ink">{f.totalModels}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-ink-secondary">{f.moeCount}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-ink">
                      {formatCompactNumber(f.downloads || null)}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-ink-secondary">
                      {formatPrice(f.avgPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
          );
        })()
      ) : (
        <section className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
          {isLoading && !liveData ? (
            <div className="p-8 space-y-3" aria-busy="true">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-9 bg-surface-muted/80 rounded animate-pulse" />
              ))}
            </div>
          ) : displayedRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="font-serif text-lg text-ink">No matching models in this lens</div>
              <p className="text-xs text-ink-muted">
                Try broadening your search, switching hardware target, or selecting All Sources.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFamilyFilter('All');
                  setSourceFilter('all');
                  setLens('moe');
                }}
                className="mt-2 px-3.5 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[980px]">
                  <thead>
                    <tr className="border-b border-border-hairline bg-canvas/80 text-[11px] font-semibold text-ink-muted select-none">
                      <th className="py-3 px-5 cursor-pointer hover:text-ink" onClick={() => toggleSort('name')}>
                        Model {renderSortIcon('name')}
                      </th>
                      <th className="py-3 px-3 text-right cursor-pointer hover:text-ink" onClick={() => toggleSort('params')}>
                        Total {renderSortIcon('params')}
                      </th>
                      <th className="py-3 px-3 text-right cursor-pointer hover:text-ink" onClick={() => toggleSort('active')}>
                        Active {renderSortIcon('active')}
                      </th>
                      <th className="py-3 px-3 text-right cursor-pointer hover:text-ink" onClick={() => toggleSort('context')}>
                        Ctx {renderSortIcon('context')}
                      </th>
                      <th className="py-3 px-3 text-right cursor-pointer hover:text-ink" onClick={() => toggleSort('price')}>
                        $/1M (Blend) {renderSortIcon('price')}
                      </th>
                      <th className="py-3 px-3 text-right cursor-pointer hover:text-ink" onClick={() => toggleSort('downloads')}>
                        HF Downloads {renderSortIcon('downloads')}
                      </th>
                      <th className="py-3 px-3 text-right cursor-pointer hover:text-ink" onClick={() => toggleSort('vram')}>
                        {quant.label} VRAM {renderSortIcon('vram')}
                      </th>
                      <th className="py-3 px-3 text-right cursor-pointer hover:text-ink" onClick={() => toggleSort('tps')}>
                        Est. tok/s {renderSortIcon('tps')}
                      </th>
                      <th className="py-3 px-5 text-right">Fit ({hw.shortLabel})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline text-xs">
                    {displayedRows.map((row) => {
                      const sourceLabel =
                        row.originType === 'curated+live'
                          ? 'Curated + Live'
                          : row.originType === 'curated'
                          ? 'Curated'
                          : row.originType === 'openrouter'
                          ? 'OpenRouter'
                          : 'Hugging Face';
                      return (
                        <tr
                          key={row.key}
                          onClick={() => setActiveRow(row)}
                          className="hover:bg-canvas/80 transition-colors cursor-pointer"
                        >
                          <td className="py-3 px-5 max-w-[300px]">
                            <div className="font-semibold text-ink truncate" title={row.displayName}>
                              {row.displayName}
                            </div>
                            <div className="text-[11px] text-ink-muted mt-0.5 truncate">
                              {(() => {
                                const lin = resolveLineageForFamily(row.family);
                                const target: AtlasLinkTarget = lin
                                  ? { tab: 'qwen', lineage: lin }
                                  : { tab: 'catalog', family: row.family };
                                return (
                                  <a
                                    href={buildAtlasHref(target)}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (onNavigate && isPlainLeftClick(e)) {
                                        e.preventDefault();
                                        onNavigate(target);
                                      }
                                    }}
                                    className="hover:text-lapis hover:underline underline-offset-2"
                                  >
                                    {row.family}
                                  </a>
                                );
                              })()}{' '}
                              · {row.isMoE ? 'MoE' : 'Dense'} · {sourceLabel}
                              {row.formats.length > 0 ? ` · ${row.formats.slice(0, 2).join(', ')}` : ''}
                            </div>
                            {(needsOriginCallout(row.derivation) || row.derivation.kind === 'original') && (
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span
                                  title={`${ORIGIN_LABELS[row.derivation.kind]}${row.derivation.inferred ? ' (inferred)' : ''}: ${row.derivation.note ?? ''}`}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-medium leading-none whitespace-nowrap ${ORIGIN_BADGE_STYLES[row.derivation.kind]}`}
                                >
                                  <OriginIcon kind={row.derivation.kind} />
                                  {ORIGIN_SHORT_LABELS[row.derivation.kind]}
                                  {row.derivation.inferred ? '*' : ''}
                                </span>
                                {row.derivation.multiModelBundle && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded border text-[9.5px] font-medium leading-none whitespace-nowrap bg-warn-bg text-warn-ink-strong border-warn-border">
                                    Multi-model
                                  </span>
                                )}
                                {formatDerivationLine(row.derivation) && (
                                  <span className="text-[10px] text-ink-secondary truncate max-w-[200px]">
                                    {formatDerivationLine(row.derivation)}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                            {formatParams(row.totalB)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                            {row.activeB !== null ? formatParams(row.activeB) : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                            {formatContext(row.contextLength)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                            {formatPrice(row.blendedPricePerM)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                            {formatCompactNumber(row.downloads)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                            {row.quantEstimate ? (
                              <span>
                                {row.quantEstimate.totalVramGb} GB
                                {row.quantEstimate.engramRamGb > 0 ? (
                                  <span className="text-[10px] text-ink-muted block">
                                    +{row.quantEstimate.engramRamGb} DDR
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                            {row.quantEstimate?.estTokensPerSec ? `~${row.quantEstimate.estTokensPerSec}` : '—'}
                          </td>
                          <td className="py-3 px-5 text-right text-[11px] whitespace-nowrap">
                            {row.quantEstimate ? renderFitLabel(row.quantEstimate.fit) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-3 border-t border-border-hairline bg-canvas/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                <span>
                  Showing {displayedRows.length} of {filteredRows.length} matching models · Click any row for full
                  7-quant breakdown
                </span>
                <span>Blended price = 3:1 prompt:completion per 1M tokens</span>
              </div>
            </>
          )}
        </section>
      ))}

      {/* Editorial Detail Drawer */}
      {activeRow && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-scrim backdrop-blur-[2px]"
          onClick={() => setActiveRow(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Details for ${activeRow.displayName}`}
        >
          <div
            className="w-full max-w-lg bg-surface border-l border-border-strong h-full overflow-y-auto p-6 space-y-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-border-hairline">
              <div>
                <div className="text-xs text-ink-muted mb-1">
                  {activeRow.family} · {activeRow.isMoE ? 'MoE / Sparse' : 'Dense / General'}
                  {activeRow.license ? ` · ${activeRow.license}` : ''}
                </div>
                <h3 className="font-serif text-2xl font-medium text-ink leading-tight break-words">
                  {activeRow.displayName}
                </h3>
                <p className="text-[11px] text-ink mt-2 bg-lapis-soft/50 border border-lapis/15 rounded-md px-2.5 py-1.5 leading-relaxed">
                  {activeRow.totalB === null || activeRow.totalB <= 0
                    ? 'Closed / undisclosed weights: available only through a hosted API; architecture details are not published.'
                    : activeRow.isMoE
                    ? `Sparse MoE: about ${formatParams(activeRow.activeB ?? activeRow.totalB)} of ${formatParams(activeRow.totalB)} parameters run per token${activeRow.engramB > 0 ? `, with ${activeRow.engramB}B offloaded to host RAM` : ''}.`
                    : `Dense model: all ${formatParams(activeRow.totalB)} parameters run per token, so memory use is high but behavior is straightforward.`}
                </p>
                <div className="mt-2 rounded-md border border-border-hairline bg-canvas px-2.5 py-2 text-[11px] space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium leading-none ${ORIGIN_BADGE_STYLES[activeRow.derivation.kind]}`}
                    >
                      {ORIGIN_LABELS[activeRow.derivation.kind]}
                      {activeRow.derivation.inferred ? ' *' : ''}
                    </span>
                    {activeRow.derivation.baseModel && (
                      <span className="text-ink-secondary">
                        Base:{' '}
                        {(() => {
                          const baseTok = extractBaseQueryToken(activeRow.derivation.baseModel);
                          if (!baseTok) {
                            return <strong className="text-ink font-medium">{activeRow.derivation.baseModel}</strong>;
                          }
                          const target: AtlasLinkTarget = { tab: 'catalog', q: baseTok };
                          return (
                            <a
                              href={buildAtlasHref(target)}
                              onClick={(e) => {
                                if (onNavigate && isPlainLeftClick(e)) {
                                  e.preventDefault();
                                  onNavigate(target);
                                  setActiveRow(null);
                                }
                              }}
                              className="font-medium text-lapis hover:underline underline-offset-2"
                            >
                              {activeRow.derivation.baseModel}
                            </a>
                          );
                        })()}
                        {activeRow.derivation.baseMaker ? ` (${activeRow.derivation.baseMaker})` : ''}
                      </span>
                    )}
                  </div>
                  {activeRow.derivation.note && (
                    <p className="text-ink-secondary leading-relaxed">{activeRow.derivation.note}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveRow(null)}
                className="p-2 rounded-lg hover:bg-surface-muted text-ink-secondary cursor-pointer shrink-0"
                aria-label="Close detail sheet"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Pricing & Popularity Summary */}
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="bg-canvas border border-border-hairline rounded-lg p-3.5">
                <div className="text-ink-muted">OpenRouter Pricing ($/1M)</div>
                <div className="font-mono text-base font-semibold text-ink tabular-nums mt-1">
                  {formatPrice(activeRow.blendedPricePerM)}
                </div>
                <div className="font-mono text-[11px] text-ink-secondary mt-1 tabular-nums">
                  In {formatPrice(activeRow.promptPricePerM)} · Out {formatPrice(activeRow.completionPricePerM)}
                </div>
              </div>
              <div className="bg-canvas border border-border-hairline rounded-lg p-3.5">
                <div className="text-ink-muted">Hugging Face Signals</div>
                <div className="font-mono text-base font-semibold text-ink tabular-nums mt-1">
                  {formatCompactNumber(activeRow.downloads)} dl
                </div>
                <div className="font-mono text-[11px] text-ink-secondary mt-1 tabular-nums">
                  {formatCompactNumber(activeRow.likes)} likes · Ctx {formatContext(activeRow.contextLength)}
                </div>
              </div>
            </div>

            {/* Local Use Case & Community Engines */}
            {activeRow.quantEstimate && (
              <div className="bg-surface-muted/70 rounded-lg p-3.5 text-xs space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-ink-muted">Realistic local use case</span>
                  <span className="font-medium text-ink">{activeRow.quantEstimate.localUseCaseTier}</span>
                </div>
                <div className="text-ink-secondary">
                  Community engines:{' '}
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    {activeRow.quantEstimate.suggestedEngines.map((engName, idx) => {
                      const target: AtlasLinkTarget = { tab: 'engines', q: engName };
                      return (
                        <React.Fragment key={engName}>
                          {idx > 0 && <span className="text-ink-muted">·</span>}
                          <a
                            href={buildAtlasHref(target)}
                            onClick={(e) => {
                              if (onNavigate && isPlainLeftClick(e)) {
                                e.preventDefault();
                                onNavigate(target);
                                setActiveRow(null);
                              }
                            }}
                            className="text-lapis font-medium hover:underline underline-offset-2"
                          >
                            {engName}
                          </a>
                        </React.Fragment>
                      );
                    })}
                  </span>
                </div>
                <div className="font-mono text-[10.5px] text-ink-muted pt-1 tabular-nums">
                  {activeRow.quantEstimate.formula.offloadMode} · {activeRow.quantEstimate.formula.engineLabel} (
                  {activeRow.quantEstimate.formula.engineMultiplier}×)
                </div>
              </div>
            )}

            {/* Available Weight Formats */}
            {activeRow.formats.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-ink mb-1.5">Detected Formats</div>
                <div className="font-mono text-xs text-ink-secondary">
                  {activeRow.formats.join(' · ')}
                </div>
              </div>
            )}

            {/* Live Architecture & Provider Inspectors */}
            {(activeRow.huggingfaceId || activeRow.openrouterId) && (
              <MoreDetail id="live-drawer-inspect" label="More detail: inspect source config & providers">
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {activeRow.huggingfaceId && (
                    <button
                      type="button"
                      onClick={() => void loadHfConfig(activeRow.huggingfaceId!)}
                      className="px-3 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-lapis transition-colors cursor-pointer"
                    >
                      {hfConfigState.loading && hfConfigState.repo === activeRow.huggingfaceId
                        ? 'Loading config.json…'
                        : 'Inspect HF config.json'}
                    </button>
                  )}
                  {activeRow.openrouterId && (
                    <button
                      type="button"
                      onClick={() => void loadOrEndpoints(activeRow.openrouterId!)}
                      className="px-3 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-lapis transition-colors cursor-pointer"
                    >
                      {orEndpointsState.loading && orEndpointsState.id === activeRow.openrouterId
                        ? 'Loading endpoints…'
                        : 'Inspect provider endpoints'}
                    </button>
                  )}
                </div>

                {activeRow.huggingfaceId && hfConfigState.repo === activeRow.huggingfaceId && (
                  <div className="bg-canvas border border-border-hairline rounded-lg p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">Hugging Face config.json</span>
                      {hfConfigState.data && safeExternalHref(hfConfigState.data.sourceUrl) && (
                        <a
                          href={safeExternalHref(hfConfigState.data.sourceUrl)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-lapis hover:underline inline-flex items-center gap-1"
                        >
                          Source
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    {hfConfigState.error && (
                      <div className="text-[11px] text-ink-muted">{hfConfigState.error}</div>
                    )}
                    {hfConfigState.data && (
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[11px] tabular-nums">
                        <div className="text-ink-muted">
                          Type: <span className="text-ink">{hfConfigState.data.modelType ?? '—'}</span>
                        </div>
                        <div className="text-ink-muted">
                          Layers: <span className="text-ink">{hfConfigState.data.numLayers ?? '—'}</span>
                        </div>
                        <div className="text-ink-muted">
                          Hidden: <span className="text-ink">{hfConfigState.data.hiddenSize ?? '—'}</span>
                        </div>
                        <div className="text-ink-muted">
                          Heads/KV:{' '}
                          <span className="text-ink">
                            {hfConfigState.data.numAttentionHeads ?? '—'} / {hfConfigState.data.numKvHeads ?? '—'}
                          </span>
                        </div>
                        <div className="text-ink-muted">
                          Experts:{' '}
                          <span className="text-ink">
                            {hfConfigState.data.numExperts
                              ? `${hfConfigState.data.numExperts} (top-${hfConfigState.data.numExpertsPerToken ?? '?'})`
                              : 'Dense / N/A'}
                          </span>
                        </div>
                        <div className="text-ink-muted">
                          Max pos:{' '}
                          <span className="text-ink">
                            {formatContext(hfConfigState.data.maxPositionEmbeddings)}
                          </span>
                        </div>
                        <div className="text-ink-muted">
                          Dtype: <span className="text-ink">{hfConfigState.data.torchDtype ?? '—'}</span>
                        </div>
                        <div className="text-ink-muted">
                          Quant: <span className="text-ink">{hfConfigState.data.quantMethod ?? 'none'}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeRow.openrouterId && orEndpointsState.id === activeRow.openrouterId && (
                  <div className="bg-canvas border border-border-hairline rounded-lg overflow-hidden text-xs">
                    <div className="px-3.5 py-2 border-b border-border-hairline font-semibold text-ink">
                      OpenRouter Provider Endpoints
                    </div>
                    {orEndpointsState.error && (
                      <div className="px-3.5 py-2.5 text-[11px] text-ink-muted">{orEndpointsState.error}</div>
                    )}
                    {orEndpointsState.data && orEndpointsState.data.endpoints.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr className="border-b border-border-hairline text-[10px] text-ink-muted bg-surface/70">
                              <th className="py-1.5 px-3">Provider</th>
                              <th className="py-1.5 px-2">Quant</th>
                              <th className="py-1.5 px-2 text-right">In / Out</th>
                              <th className="py-1.5 px-3 text-right">Uptime</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border-hairline font-mono tabular-nums">
                            {orEndpointsState.data.endpoints.slice(0, 8).map((ep, idx) => (
                              <tr key={`${ep.providerName}-${ep.quantization}-${idx}`}>
                                <td className="py-1.5 px-3 font-sans font-medium text-ink truncate max-w-[130px]">
                                  {ep.providerName}
                                </td>
                                <td className="py-1.5 px-2 text-ink-secondary">{ep.quantization}</td>
                                <td className="py-1.5 px-2 text-right text-ink-secondary whitespace-nowrap">
                                  {formatPrice(ep.promptPricePerM)} / {formatPrice(ep.completionPricePerM)}
                                </td>
                                <td className="py-1.5 px-3 text-right text-ink-muted">
                                  {ep.uptimeLast30m !== null ? `${ep.uptimeLast30m}%` : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : orEndpointsState.data ? (
                      <div className="px-3.5 py-2.5 text-[11px] text-ink-muted">
                        No individual endpoints returned for this model.
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
              </MoreDetail>
            )}

            {/* Full 7-Quant Memory & Quality Table */}
            {activeRow.backboneB !== null && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <span className="text-xs font-semibold text-ink inline-flex items-center gap-1">
                    Quantization Matrix ({formatContext(contextLength)} ctx · {hw.shortLabel})
                    <Hint termKey="quants" />
                    <Hint termKey="kv-cache" />
                  </span>
                  <select
                    aria-label="KV cache precision"
                    value={drawerKvQuant}
                    onChange={(e) => setDrawerKvQuant(e.target.value as KvQuantId)}
                    className="bg-canvas border border-border-hairline rounded px-2 py-1 text-[11px] font-mono text-ink focus:border-lapis focus:outline-none"
                  >
                    {KV_QUANT_PRESETS.map((kq) => (
                      <option key={kq.id} value={kq.id}>
                        {kq.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="border border-border-hairline rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-canvas border-b border-border-hairline text-[10px] font-semibold text-ink-muted">
                        <th className="py-2 px-3">Quant</th>
                        <th className="py-2 px-2 text-right">VRAM</th>
                        <th className="py-2 px-2 text-right">KV</th>
                        <th className="py-2 px-2 text-right">Qual.</th>
                        <th className="py-2 px-2 text-right">Tok/s</th>
                        <th className="py-2 px-3 text-right">Fit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline font-mono text-[11px] tabular-nums">
                      {QUANT_PRESETS.map((q) => {
                        const est = estimateQuantMemory(
                          activeRow.backboneB!,
                          activeRow.engramB,
                          activeRow.activeB,
                          activeRow.kvTier,
                          q.id,
                          contextLength,
                          hardwareId,
                          {
                            engineId,
                            kvQuantId: drawerKvQuant,
                            enableSpeculative,
                            customEngineMultipliers,
                            customHwUtil,
                            customHardwareProfiles,
                            modelNameHint: activeRow.displayName,
                          }
                        );
                        return (
                          <tr key={q.id} className={q.id === quantId ? 'bg-lapis-soft/45' : ''}>
                            <td className="py-2 px-3 font-sans font-medium text-ink">{q.label}</td>
                            <td className="py-2 px-2 text-right text-ink">{est.totalVramGb}</td>
                            <td className="py-2 px-2 text-right text-ink-secondary">{est.kvCacheGb}</td>
                            <td className="py-2 px-2 text-right text-ink-secondary">
                              {est.qualityRetentionPct.toFixed(0)}%
                            </td>
                            <td className="py-2 px-2 text-right text-ink-secondary">
                              {est.estTokensPerSec ? `~${est.estTokensPerSec}` : '—'}
                            </td>
                            <td className="py-2 px-3 text-right font-sans text-[10px] whitespace-nowrap">
                              {renderFitLabel(est.fit)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Actions & Safe External Links */}
            <div className="pt-4 border-t border-border-hairline flex flex-wrap gap-2.5">
              {activeRow.curatedId ? (
                <>
                  <a
                    href={buildAtlasHref({ tab: 'compare', a: activeRow.curatedId })}
                    onClick={(e) => {
                      if (isPlainLeftClick(e)) {
                        e.preventDefault();
                        onInspectCurated(activeRow.curatedId!);
                        setActiveRow(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-lapis text-white text-xs font-medium hover:bg-lapis-hover transition-colors"
                  >
                    Open in Compare
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                  <a
                    href={buildAtlasHref({ tab: 'map', model: activeRow.curatedId })}
                    onClick={(e) => {
                      if (onNavigate && isPlainLeftClick(e)) {
                        e.preventDefault();
                        onNavigate({ tab: 'map', model: activeRow.curatedId! });
                        setActiveRow(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong"
                  >
                    On Map
                  </a>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onPromoteLiveModel(activeRow);
                    setActiveRow(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ink text-ink-contrast text-xs font-medium hover:bg-ink-hover transition-colors cursor-pointer"
                >
                  Add to curated atlas
                </button>
              )}
              <a
                href={buildAtlasHref({ tab: 'catalog', q: activeRow.displayName })}
                onClick={(e) => {
                  if (onNavigate && isPlainLeftClick(e)) {
                    e.preventDefault();
                    onNavigate({ tab: 'catalog', q: activeRow.displayName });
                    setActiveRow(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong"
              >
                Master View
              </a>
              {resolveLineageForFamily(activeRow.family) && (
                <a
                  href={buildAtlasHref({
                    tab: 'qwen',
                    lineage: resolveLineageForFamily(activeRow.family)!,
                  })}
                  onClick={(e) => {
                    const lin = resolveLineageForFamily(activeRow.family)!;
                    if (onNavigate && isPlainLeftClick(e)) {
                      e.preventDefault();
                      onNavigate({ tab: 'qwen', lineage: lin });
                      setActiveRow(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong"
                >
                  Family Lineage
                </a>
              )}
              {safeExternalHref(activeRow.openrouterUrl) && (
                <a
                  href={safeExternalHref(activeRow.openrouterUrl)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong transition-colors"
                >
                  OpenRouter
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
              {safeExternalHref(activeRow.huggingfaceUrl) && (
                <a
                  href={safeExternalHref(activeRow.huggingfaceUrl)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong transition-colors"
                >
                  Hugging Face
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
