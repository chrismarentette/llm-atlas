import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Copy, Download, ExternalLink, Plus, RotateCcw, Upload, X } from 'lucide-react';
import {
  ACTIVE_ENGINES,
  ENGINE_CATALOG,
  ENGINE_CATEGORIES,
  ENGINE_REGISTRY_META,
  getEngineById,
  HARDWARE_INDEX,
} from '../data/enginesAndHardware';
import { CONTEXT_OPTIONS, KV_QUANT_PRESETS, MODELS, QUANT_PRESETS } from '../data/moeAtlas';
import { IS_STATIC_BUILD } from '../utils/runtime';
import type {
  BackendTag,
  CuratedModel,
  EngineCategory,
  EngineRadarItem,
  EngineRadarPayload,
  HardwareId,
  HardwarePreset,
  HardwareTarget,
  KvQuantId,
  LiveCatalogPayload,
  QuantId,
  RuntimeReleasesPayload,
  VerificationStatus,
} from '../types/atlas';
import {
  estimateQuantMemory,
  formatContext,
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
import {
  buildAtlasHref,
  isPlainLeftClick,
  type AtlasLinkTarget,
} from '../utils/atlasLinks';
import { matchFuzzyQuery, parseSearchQuery } from '../utils/fuzzySearch';
import { SmartSearchBar } from './SmartSearchBar';

interface EnginesAndHardwareProps {
  curatedModels: CuratedModel[];
  liveData: LiveCatalogPayload | null;
  quantId: QuantId;
  onChangeQuant: (id: QuantId) => void;
  contextLength: number;
  onChangeContext: (ctx: number) => void;
  hardwareId: HardwareId;
  onChangeHardware: (hw: HardwareId) => void;
  engineId: string;
  onChangeEngine: (engineId: string) => void;
  enableSpeculative: boolean;
  onToggleSpeculative: (val: boolean) => void;
  customEngineMultipliers: Record<string, number>;
  onChangeEngineMultiplier: (engineId: string, value: number) => void;
  customHwUtil: Record<string, number>;
  onChangeHwUtil: (hwId: string, value: number) => void;
  onResetCalibration: () => void;
  hardwarePresets: HardwarePreset[];
  activeHardwarePresetId: string | null;
  customHardwareProfiles: HardwareTarget[];
  onSaveHardwarePreset: (preset: Omit<HardwarePreset, 'id'>) => void;
  onApplyHardwarePreset: (preset: HardwarePreset) => void;
  onDeleteHardwarePreset: (presetId: string) => void;
  kvQuantId?: KvQuantId;
  onChangeKvQuant?: (id: KvQuantId) => void;
  onExportWorkspace?: () => void;
  onImportWorkspace?: (file: File) => void;
  onNavigate?: (target: AtlasLinkTarget) => void;
  linkSeed?: { nonce: number; target: AtlasLinkTarget } | null;
}

const STATUS_STYLE: Record<VerificationStatus, string> = {
  VERIFIED: 'text-good-ink',
  UNVERIFIED: 'text-warn-ink',
  'CLEAN-ROOM ONLY': 'text-bad-ink',
  QUIET: 'text-ink-muted',
  MAINTENANCE: 'text-warn-ink',
  ARCHIVED: 'text-ink-muted',
};

export const EnginesAndHardware: React.FC<EnginesAndHardwareProps> = ({
  curatedModels,
  liveData,
  quantId,
  onChangeQuant,
  contextLength,
  onChangeContext,
  hardwareId,
  onChangeHardware,
  engineId,
  onChangeEngine,
  enableSpeculative,
  onToggleSpeculative,
  customEngineMultipliers,
  onChangeEngineMultiplier,
  customHwUtil,
  onChangeHwUtil,
  onResetCalibration,
  hardwarePresets,
  activeHardwarePresetId,
  customHardwareProfiles,
  onSaveHardwarePreset,
  onApplyHardwarePreset,
  onDeleteHardwarePreset,
  kvQuantId = 'q8_0',
  onChangeKvQuant,
  onExportWorkspace,
  onImportWorkspace,
  onNavigate,
  linkSeed,
}) => {
  const [calcModelId, setCalcModelId] = useState<string>('qwen38-flash-next');
  const [categoryFilter, setCategoryFilter] = useState<EngineCategory | 'all'>('all');
  const [showLegacy, setShowLegacy] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [engineSortKey, setEngineSortKey] = useState<'default' | 'name' | 'status' | 'repos' | 'mult'>('default');
  const [engineSortDir, setEngineSortDir] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    if (!linkSeed) return;
    const t = linkSeed.target;
    if (t.q !== undefined) setSearchQuery(t.q);
    if (t.engine) {
      const found = getEngineById(t.engine);
      if (found) {
        if (found.category === 'legacy') {
          setShowLegacy(true);
        } else {
          onChangeEngine(found.id);
        }
        if (t.q === undefined) setSearchQuery(found.name);
      }
    }
    setCategoryFilter('all');
  }, [linkSeed, onChangeEngine]);
  const [releasesData, setReleasesData] = useState<RuntimeReleasesPayload | null>(null);
  const [releasesLoading, setReleasesLoading] = useState<boolean>(false);
  const [radarData, setRadarData] = useState<EngineRadarPayload | null>(null);
  const [radarLoading, setRadarLoading] = useState<boolean>(false);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [copiedRepo, setCopiedRepo] = useState<string | null>(null);
  const [localKvQuant, setLocalKvQuant] = useState<KvQuantId>(kvQuantId);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const effectiveKvQuant = onChangeKvQuant ? kvQuantId : localKvQuant;
  const setEffectiveKvQuant = onChangeKvQuant ?? setLocalKvQuant;

  const radarRefreshUntilMs = radarData?.nextRefreshAt ? Date.parse(radarData.nextRefreshAt) : 0;
  const radarCooldownUntilMs = radarData?.cooldownUntil ? Date.parse(radarData.cooldownUntil) : 0;
  const radarBlockedUntilMs = Math.max(
    Number.isFinite(radarRefreshUntilMs) ? radarRefreshUntilMs : 0,
    Number.isFinite(radarCooldownUntilMs) ? radarCooldownUntilMs : 0
  );
  const radarWaitSeconds = radarBlockedUntilMs > nowMs ? Math.ceil((radarBlockedUntilMs - nowMs) / 1000) : 0;
  const radarRateLimited = Boolean(radarData?.rateLimited && radarCooldownUntilMs > nowMs);

  const releasesCooldownUntilMs = releasesData?.cooldownUntil ? Date.parse(releasesData.cooldownUntil) : 0;
  const releasesRateLimited = Boolean(releasesData?.rateLimited && releasesCooldownUntilMs > nowMs);

  useEffect(() => {
    const targetMs = Math.max(
      radarBlockedUntilMs > Date.now() ? radarBlockedUntilMs : 0,
      releasesCooldownUntilMs > Date.now() ? releasesCooldownUntilMs : 0
    );
    if (!targetMs) return;
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= targetMs) {
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [radarBlockedUntilMs, releasesCooldownUntilMs]);

  const formatWaitLabel = (seconds: number): string => {
    if (seconds >= 60) {
      const mins = Math.floor(seconds / 60);
      const rem = seconds % 60;
      return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
    }
    return `${seconds}s`;
  };

  // Strictly opt-in: never fires automatically on page load, and respects server cooldown.
  const handleScanRadar = async (forceRefresh = false) => {
    if (IS_STATIC_BUILD) return;
    if (forceRefresh && radarWaitSeconds > 0) return;
    setRadarLoading(true);
    setRadarError(null);
    try {
      const res = await fetch(forceRefresh ? '/api/engines/radar?refresh=1' : '/api/engines/radar');
      const payload = (await res.json()) as EngineRadarPayload;
      setNowMs(Date.now());
      if (!res.ok || !payload.ok) {
        setRadarError(payload.error ?? 'Could not reach public search APIs right now.');
      } else if (payload.rateLimited && payload.error) {
        setRadarError(payload.error);
      }
      setRadarData(payload);
    } catch {
      setRadarError('Could not reach Engine Radar endpoint.');
    } finally {
      setRadarLoading(false);
    }
  };

  const handleCopyCandidateJson = async (item: EngineRadarItem) => {
    const slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'new-engine';
    const entry = {
      id: slug,
      name: item.name,
      repo: item.repo,
      repoUrl: item.url,
      category: 'bespoke-hw',
      status: ['UNVERIFIED'],
      license: item.license ?? 'Unknown',
      summary: item.description || 'Public repository discovered via Engine Radar; verify source and buildability before promotion.',
      backends: ['cuda'],
      formats: ['GGUF'],
      defaultMultiplier: 1.0,
      supportsSpeculative: false,
      supportsOffload: false,
      modelAffinity: ['Universal'],
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(entry, null, 2));
      setCopiedRepo(item.repo);
      window.setTimeout(() => setCopiedRepo((prev) => (prev === item.repo ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  useEffect(() => {
    if (IS_STATIC_BUILD) return;
    let active = true;
    setReleasesLoading(true);
    fetch('/api/runtimes/releases')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: RuntimeReleasesPayload | null) => {
        if (active && data) setReleasesData(data);
      })
      .catch(() => {
        // leave null on error
      })
      .finally(() => {
        if (active) setReleasesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Personal hardware preset builder state
  const [presetFormMode, setPresetFormMode] = useState<'closed' | 'snapshot' | 'custom'>('closed');
  const [presetName, setPresetName] = useState<string>('');
  const [presetError, setPresetError] = useState<string | null>(null);
  const [customTier, setCustomTier] = useState<HardwareTarget['tier']>('consumer-gpu');
  const [customUnified, setCustomUnified] = useState<boolean>(false);
  const [customVramGb, setCustomVramGb] = useState<number>(48);
  const [customHostRamGb, setCustomHostRamGb] = useState<number>(128);
  const [customBwGbps, setCustomBwGbps] = useState<number>(1008);
  const [customHostBwGbps, setCustomHostBwGbps] = useState<number>(80);
  const [customBaseUtil, setCustomBaseUtil] = useState<number>(0.62);
  const [customBackend, setCustomBackend] = useState<BackendTag>('cuda');

  const allHardwareProfiles = useMemo(
    () => [...customHardwareProfiles, ...HARDWARE_INDEX],
    [customHardwareProfiles]
  );

  const calcModels = useMemo(() => {
    const valid = curatedModels.filter((m) => m.backboneB > 0 && m.activeB > 0);
    return valid.length > 0 ? valid : MODELS;
  }, [curatedModels]);

  const selectedModel = useMemo(
    () => calcModels.find((m) => m.id === calcModelId) ?? calcModels[0],
    [calcModels, calcModelId]
  );
  const selectedHw = getHardwareTarget(hardwareId, customHardwareProfiles);
  const selectedEngine = useMemo(
    () => ENGINE_CATALOG.find((e) => e.id === engineId) ?? ENGINE_CATALOG[0],
    [engineId]
  );

  const estimate = useMemo(
    () =>
      estimateQuantMemory(
        selectedModel.backboneB,
        selectedModel.engramB,
        selectedModel.activeB,
        selectedModel.kvTier,
        quantId,
        contextLength,
        hardwareId,
        {
          engineId,
          kvQuantId: effectiveKvQuant,
          hasDrafter: selectedModel.hasDrafter,
          drafterTypeText: selectedModel.extras.drafter,
          enableSpeculative,
          customEngineMultipliers,
          customHwUtil,
          customHardwareProfiles,
          modelNameHint: selectedModel.name,
        }
      ),
    [
      selectedModel,
      quantId,
      effectiveKvQuant,
      contextLength,
      hardwareId,
      engineId,
      enableSpeculative,
      customEngineMultipliers,
      customHwUtil,
      customHardwareProfiles,
    ]
  );

  const currentEngineMult =
    customEngineMultipliers[selectedEngine.id] ?? selectedEngine.defaultMultiplier;
  const currentHwUtil = customHwUtil[selectedHw.id] ?? selectedHw.baseUtilization;
  const hasCustomCalibration =
    Object.keys(customEngineMultipliers).length > 0 || Object.keys(customHwUtil).length > 0;

  const openPresetForm = (mode: 'closed' | 'snapshot' | 'custom') => {
    setPresetError(null);
    setPresetFormMode(mode);
    if (mode === 'snapshot') {
      setPresetName(`${selectedHw.shortLabel} · ${selectedEngine.name}`);
    } else if (mode === 'custom') {
      setPresetName('');
    }
  };

  const handleSubmitPreset = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = presetName.trim();
    if (!cleanName) {
      setPresetError('Enter a name for this hardware preset.');
      return;
    }

    if (presetFormMode === 'snapshot') {
      onSaveHardwarePreset({
        name: cleanName,
        hardwareId,
        customHardware: selectedHw.isCustom ? selectedHw : undefined,
        engineId,
        quantId,
        contextLength,
        enableSpeculative,
        hwUtilOverride: customHwUtil[hardwareId],
        engineMultOverride: customEngineMultipliers[engineId],
      });
    } else if (presetFormMode === 'custom') {
      const safeVram = Math.max(4, Math.min(8192, Number(customVramGb) || 24));
      const safeHostRam = customUnified
        ? safeVram
        : Math.max(8, Math.min(16384, Number(customHostRamGb) || 64));
      const safeBw = Math.max(20, Math.min(100000, Number(customBwGbps) || 256));
      const safeHostBw = customUnified
        ? safeBw
        : Math.max(10, Math.min(5000, Number(customHostBwGbps) || 64));
      const safeUtil = Math.max(0.3, Math.min(0.9, Number(customBaseUtil) || 0.6));
      const customId = `custom-hw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const shortLabel = cleanName.length > 18 ? `${cleanName.slice(0, 17)}…` : cleanName;

      const customRig: HardwareTarget = {
        id: customId,
        label: `${cleanName} (${safeVram} GB${customUnified ? ' Unified' : ''})`,
        shortLabel,
        tier: customUnified ? 'unified' : customTier,
        vramGb: safeVram,
        hostRamGb: safeHostRam,
        isUnified: customUnified,
        bandwidthGbps: safeBw,
        hostBandwidthGbps: safeHostBw,
        baseUtilization: safeUtil,
        backends: [customBackend, 'cpu'],
        typicalUseCase: `Custom user rig saved locally (${safeVram} GB${customUnified ? ' unified' : ` + ${safeHostRam} GB DDR`}, ${safeBw} GB/s).`,
        recommendedEngineIds: [engineId, 'llama-cpp'],
        isCustom: true,
      };

      onSaveHardwarePreset({
        name: cleanName,
        hardwareId: customId,
        customHardware: customRig,
        engineId,
        quantId,
        contextLength,
        enableSpeculative,
      });
    }

    setPresetFormMode('closed');
    setPresetName('');
    setPresetError(null);
  };

  // Map live Hugging Face format counts for real community readiness signals
  const formatCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of liveData?.formatStats ?? []) {
      map.set(f.format.toLowerCase(), f.count);
    }
    return map;
  }, [liveData]);

  const parsedQuery = useMemo(() => parseSearchQuery(searchQuery), [searchQuery]);
  const hasSearchQuery = parsedQuery.includes.length > 0 || parsedQuery.excludes.length > 0;

  const toggleEngineSort = (key: 'name' | 'status' | 'repos' | 'mult') => {
    if (engineSortKey === key) {
      setEngineSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setEngineSortKey(key);
      setEngineSortDir(key === 'repos' || key === 'mult' ? 'desc' : 'asc');
    }
  };

  const renderEngineSortIcon = (key: 'name' | 'status' | 'repos' | 'mult') => {
    if (engineSortKey !== key) return <ArrowUpDown className="w-3 h-3 inline ml-1 opacity-45" aria-hidden="true" />;
    return engineSortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1 text-lapis" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1 text-lapis" aria-hidden="true" />
    );
  };

  const filteredEngines = useMemo(() => {
    const scored: Array<{ e: (typeof ENGINE_CATALOG)[number]; score: number }> = [];
    for (const e of ENGINE_CATALOG) {
      if (categoryFilter === 'all') {
        if (!showLegacy && e.category === 'legacy') continue;
      } else if (e.category !== categoryFilter) {
        continue;
      }
      let score = 0;
      if (hasSearchQuery) {
        const res = matchFuzzyQuery(parsedQuery, {
          primary: `${e.name} ${e.id} ${e.repo}`,
          text: [
            e.summary,
            e.note ?? '',
            e.backends.join(' '),
            e.formats.join(' '),
            e.modelAffinity.join(' '),
            e.status.join(' '),
            e.license,
            e.category,
            e.supportsOffload ? 'offload tiered' : '',
            e.supportsSpeculative ? 'speculative drafter' : '',
          ].join(' '),
          fields: {
            backend: e.backends.join(' '),
            format: e.formats.join(' '),
            formats: e.formats.join(' '),
            status: e.status.join(' '),
            category: e.category,
            affinity: e.modelAffinity.join(' '),
            license: e.license,
          },
        });
        if (!res.matched) continue;
        score = res.score;
      }
      scored.push({ e, score });
    }
    const repoCountFor = (eng: (typeof ENGINE_CATALOG)[number]) =>
      eng.formats.reduce((sum, fmt) => sum + (formatCountMap.get(fmt.toLowerCase()) ?? 0), 0);
    const STATUS_RANK: Record<string, number> = {
      VERIFIED: 0,
      MAINTENANCE: 1,
      QUIET: 2,
      UNVERIFIED: 3,
      'CLEAN-ROOM ONLY': 4,
      ARCHIVED: 5,
    };
    if (engineSortKey === 'default') {
      if (hasSearchQuery) scored.sort((a, b) => b.score - a.score);
    } else {
      scored.sort((a, b) => {
        let cmp = 0;
        if (engineSortKey === 'name') {
          cmp = a.e.name.localeCompare(b.e.name);
        } else if (engineSortKey === 'status') {
          const sa = Math.min(...a.e.status.map((s) => STATUS_RANK[s] ?? 9));
          const sb = Math.min(...b.e.status.map((s) => STATUS_RANK[s] ?? 9));
          cmp = sa - sb;
        } else if (engineSortKey === 'repos') {
          cmp = repoCountFor(a.e) - repoCountFor(b.e);
        } else if (engineSortKey === 'mult') {
          const ma = customEngineMultipliers[a.e.id] ?? a.e.defaultMultiplier;
          const mb = customEngineMultipliers[b.e.id] ?? b.e.defaultMultiplier;
          cmp = ma - mb;
        }
        return cmp !== 0 ? (engineSortDir === 'asc' ? cmp : -cmp) : a.e.name.localeCompare(b.e.name);
      });
    }
    return scored.map((s) => s.e);
  }, [categoryFilter, showLegacy, hasSearchQuery, parsedQuery, engineSortKey, engineSortDir, formatCountMap, customEngineMultipliers]);

  // Quick cross-hardware comparison table for the selected calculator model
  const hardwareComparisonRows = useMemo(
    () =>
      allHardwareProfiles.map((hw) => {
        const est = estimateQuantMemory(
          selectedModel.backboneB,
          selectedModel.engramB,
          selectedModel.activeB,
          selectedModel.kvTier,
          quantId,
          contextLength,
          hw.id,
          {
            engineId: hw.recommendedEngineIds[0] ?? 'llama-cpp',
            kvQuantId: effectiveKvQuant,
            hasDrafter: selectedModel.hasDrafter,
            drafterTypeText: selectedModel.extras.drafter,
            enableSpeculative,
            customEngineMultipliers,
            customHwUtil,
            customHardwareProfiles,
            modelNameHint: selectedModel.name,
          }
        );
        return { hw, est };
      }),
    [
      allHardwareProfiles,
      selectedModel,
      quantId,
      effectiveKvQuant,
      contextLength,
      enableSpeculative,
      customEngineMultipliers,
      customHwUtil,
      customHardwareProfiles,
    ]
  );

  const hardwareTableOpen = useSectionOpen('engines-hw-table');
  const quantGuideOpen = useSectionOpen('engines-quant-guide');
  const engineDirOpen = useSectionOpen('engines-engine-dir');

  return (
    <div className="space-y-6">
      {/* Personal Saved Hardware Presets */}
      <section className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg sm:text-xl font-medium text-ink tracking-tight">
              My Hardware Presets
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Save one or more personal rigs locally in this browser to switch fit and tok/s across every view.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onExportWorkspace && (
              <button
                type="button"
                onClick={onExportWorkspace}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs text-ink-secondary hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                title="Export curated list, presets, and custom rigs as JSON"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export JSON
              </button>
            )}
            {onImportWorkspace && (
              <label
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs text-ink-secondary hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                title="Import saved workspace JSON"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Import JSON
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportWorkspace(file);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            <button
              type="button"
              onClick={() => openPresetForm(presetFormMode === 'snapshot' ? 'closed' : 'snapshot')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Save current setup
            </button>
            <button
              type="button"
              onClick={() => openPresetForm(presetFormMode === 'custom' ? 'closed' : 'custom')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ink text-ink-contrast text-xs font-medium hover:bg-ink-hover transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add custom rig
            </button>
          </div>
        </div>

        {hardwarePresets.length === 0 ? (
          <div className="text-xs text-ink-secondary bg-canvas border border-border-hairline rounded-lg px-4 py-3">
            No personal presets saved yet. The atlas starts on a universal neutral baseline ({HARDWARE_INDEX[0].shortLabel} · llama.cpp) — save your own hardware setup or define a custom rig anytime.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {hardwarePresets.map((preset) => {
              const target = getHardwareTarget(preset.hardwareId, customHardwareProfiles);
              const eng = getEngineById(preset.engineId);
              const q = getQuantPreset(preset.quantId);
              const isActive = activeHardwarePresetId === preset.id;
              return (
                <div
                  key={preset.id}
                  className={`rounded-lg border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                    isActive
                      ? 'bg-lapis-soft/45 border-lapis'
                      : 'bg-canvas border-border-hairline hover:border-border-strong'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{preset.name}</div>
                      <div className="text-[11px] font-mono text-ink-secondary mt-0.5 tabular-nums">
                        {target.isUnified
                          ? `${target.vramGb} GB unified`
                          : `${target.vramGb} / ${target.hostRamGb} GB`}{' '}
                        · {target.bandwidthGbps} GB/s
                        {target.isCustom ? ' · custom' : ''}
                      </div>
                      <div className="text-[11px] text-ink-muted mt-1">
                        {eng.name} · {q.label} · {formatContext(preset.contextLength)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteHardwarePreset(preset.id)}
                      aria-label={`Delete preset ${preset.name}`}
                      className="p-1 text-ink-muted hover:text-ink rounded transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-border-hairline/80 text-xs">
                    <span className="text-[11px] text-ink-muted">
                      {preset.enableSpeculative ? 'Speculative on' : 'Speculative off'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onApplyHardwarePreset(preset)}
                      className={`font-medium cursor-pointer ${
                        isActive ? 'text-lapis' : 'text-ink hover:text-lapis'
                      }`}
                    >
                      {isActive ? 'Active' : 'Use preset'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {presetFormMode !== 'closed' && (
          <form
            onSubmit={handleSubmitPreset}
            className="bg-canvas border border-border-hairline rounded-lg p-4 space-y-3"
          >
            <div className="text-xs font-semibold text-ink">
              {presetFormMode === 'snapshot'
                ? 'Save current calculator setup as a preset'
                : 'Define a custom hardware rig (extends the Hardware Index locally)'}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="preset-name" className="block text-[11px] text-ink-muted mb-1">
                  Preset / Rig Name
                </label>
                <input
                  id="preset-name"
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder={presetFormMode === 'custom' ? 'e.g., Dual RTX 3090 Home Server' : 'e.g., Main Desk Rig'}
                  className="w-full bg-surface border border-border-hairline rounded-lg px-3 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                />
              </div>

              {presetFormMode === 'snapshot' ? (
                <div className="sm:col-span-2 flex items-end text-[11px] text-ink-muted pb-1.5">
                  Captures: {selectedHw.shortLabel} · {selectedEngine.name} · {getQuantPreset(quantId).label} ·{' '}
                  {formatContext(contextLength)} · {enableSpeculative ? 'spec on' : 'spec off'}
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="custom-tier" className="block text-[11px] text-ink-muted mb-1">
                      Class
                    </label>
                    <select
                      id="custom-tier"
                      value={customTier}
                      onChange={(e) => setCustomTier(e.target.value as HardwareTarget['tier'])}
                      className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                    >
                      <option value="consumer-gpu">Consumer GPU</option>
                      <option value="unified">Unified Memory</option>
                      <option value="workstation">Workstation / Multi-GPU</option>
                      <option value="datacenter">Datacenter</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="custom-backend" className="block text-[11px] text-ink-muted mb-1">
                      Primary Backend
                    </label>
                    <select
                      id="custom-backend"
                      value={customBackend}
                      onChange={(e) => setCustomBackend(e.target.value as BackendTag)}
                      className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                    >
                      <option value="cuda">CUDA</option>
                      <option value="rocm">ROCm</option>
                      <option value="strix-halo">Strix Halo</option>
                      <option value="metal">Apple Metal</option>
                      <option value="vulkan">Vulkan</option>
                      <option value="sycl">SYCL / OneAPI</option>
                      <option value="cpu">CPU / DDR</option>
                    </select>
                  </div>
                </>
              )}
            </div>

            {presetFormMode === 'custom' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
                <div>
                  <label htmlFor="custom-vram" className="block text-[11px] text-ink-muted mb-1">
                    {customUnified ? 'Usable Unified (GB)' : 'VRAM (GB)'}
                  </label>
                  <input
                    id="custom-vram"
                    type="number"
                    min={4}
                    max={8192}
                    value={customVramGb}
                    onChange={(e) => setCustomVramGb(Number(e.target.value))}
                    className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-lapis focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="custom-ram" className="block text-[11px] text-ink-muted mb-1">
                    Host RAM (GB)
                  </label>
                  <input
                    id="custom-ram"
                    type="number"
                    min={8}
                    max={16384}
                    disabled={customUnified}
                    value={customUnified ? customVramGb : customHostRamGb}
                    onChange={(e) => setCustomHostRamGb(Number(e.target.value))}
                    className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink disabled:opacity-50 focus:border-lapis focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="custom-bw" className="block text-[11px] text-ink-muted mb-1">
                    Peak BW (GB/s)
                  </label>
                  <input
                    id="custom-bw"
                    type="number"
                    min={20}
                    max={100000}
                    value={customBwGbps}
                    onChange={(e) => setCustomBwGbps(Number(e.target.value))}
                    className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-lapis focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="custom-host-bw" className="block text-[11px] text-ink-muted mb-1">
                    DDR BW (GB/s)
                  </label>
                  <input
                    id="custom-host-bw"
                    type="number"
                    min={10}
                    max={5000}
                    disabled={customUnified}
                    value={customUnified ? customBwGbps : customHostBwGbps}
                    onChange={(e) => setCustomHostBwGbps(Number(e.target.value))}
                    className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink disabled:opacity-50 focus:border-lapis focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="custom-util" className="block text-[11px] text-ink-muted mb-1">
                    Base Util (0.3–0.9)
                  </label>
                  <input
                    id="custom-util"
                    type="number"
                    min={0.3}
                    max={0.9}
                    step={0.02}
                    value={customBaseUtil}
                    onChange={(e) => setCustomBaseUtil(Number(e.target.value))}
                    className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-lapis focus:outline-none tabular-nums"
                  />
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={customUnified}
                      onChange={(e) => setCustomUnified(e.target.checked)}
                      className="accent-lapis"
                    />
                    Unified memory
                  </label>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-[11px] text-warn-ink">{presetError ?? ''}</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPresetFormMode('closed');
                    setPresetError(null);
                  }}
                  className="px-3 py-1.5 text-xs text-ink-secondary hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-lapis text-white text-xs font-medium hover:bg-lapis-hover transition-colors cursor-pointer"
                >
                  Save preset locally
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* Transparent Token-Rate Formula Explorer */}
      <section className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-border-hairline">
          <div className="max-w-3xl">
            <div className="text-xs text-ink-muted mb-1">
              Transparent Mathematical Indexing · Calibrate multipliers as engines evolve
            </div>
            <h2 className="font-serif text-xl sm:text-2xl font-medium text-ink tracking-tight">
              Token-Rate &amp; Local Use-Case Calculator
            </h2>
            <p className="text-xs text-ink-secondary mt-2 leading-relaxed">
              Pick a model, your hardware, and a quant to see whether it fits and roughly how fast it will generate.
              The number is a bandwidth-bound proxy — good for comparing options, not a benchmark.
            </p>
          </div>
          {hasCustomCalibration && (
            <button
              type="button"
              onClick={onResetCalibration}
              className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset custom multipliers
            </button>
          )}
        </div>

        {/* Input Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label htmlFor="calc-model" className="block text-[11px] text-ink-muted mb-1">
              Model
            </label>
            <select
              id="calc-model"
              value={calcModelId}
              onChange={(e) => setCalcModelId(e.target.value)}
              className="w-full bg-canvas border border-border-hairline rounded-lg px-2.5 py-2 text-xs font-medium text-ink focus:border-lapis focus:outline-none"
            >
              {calcModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.shortName} ({m.activeB}B active)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="calc-hw" className="block text-[11px] text-ink-muted mb-1">
              Hardware Profile
            </label>
            <select
              id="calc-hw"
              value={hardwareId}
              onChange={(e) => onChangeHardware(e.target.value as HardwareId)}
              className="w-full bg-canvas border border-border-hairline rounded-lg px-2.5 py-2 text-xs font-medium text-ink focus:border-lapis focus:outline-none"
            >
              {customHardwareProfiles.length > 0 && (
                <optgroup label="My Custom Rigs">
                  {customHardwareProfiles.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.label}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Reference Hardware Index">
                {HARDWARE_INDEX.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div>
            <label htmlFor="calc-engine" className="block text-[11px] text-ink-muted mb-1">
              Inference Engine
            </label>
            <select
              id="calc-engine"
              value={engineId}
              onChange={(e) => onChangeEngine(e.target.value)}
              className="w-full bg-canvas border border-border-hairline rounded-lg px-2.5 py-2 text-xs font-medium text-ink focus:border-lapis focus:outline-none"
            >
              {ACTIVE_ENGINES.map((eng) => (
                <option key={eng.id} value={eng.id}>
                  {eng.name} ({eng.defaultMultiplier.toFixed(2)}×)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="calc-quant" className="block text-[11px] text-ink-muted mb-1">
              <GlossaryTrigger termKey="quants">Weight Quant</GlossaryTrigger>
            </label>
            <select
              id="calc-quant"
              value={quantId}
              onChange={(e) => onChangeQuant(e.target.value as QuantId)}
              className="w-full bg-canvas border border-border-hairline rounded-lg px-2.5 py-2 text-xs font-mono text-ink focus:border-lapis focus:outline-none"
            >
              {QUANT_PRESETS.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="calc-kv-quant" className="block text-[11px] text-ink-muted mb-1">
              <GlossaryTrigger termKey="kv-cache">KV Cache Precision</GlossaryTrigger>
            </label>
            <select
              id="calc-kv-quant"
              value={effectiveKvQuant}
              onChange={(e) => setEffectiveKvQuant(e.target.value as KvQuantId)}
              className="w-full bg-canvas border border-border-hairline rounded-lg px-2.5 py-2 text-xs font-mono text-ink focus:border-lapis focus:outline-none"
            >
              {KV_QUANT_PRESETS.map((kq) => (
                <option key={kq.id} value={kq.id}>
                  {kq.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="calc-ctx" className="block text-[11px] text-ink-muted mb-1">
              <GlossaryTrigger termKey="context-window">Context Window</GlossaryTrigger>
            </label>
            <select
              id="calc-ctx"
              value={contextLength}
              onChange={(e) => onChangeContext(Number(e.target.value))}
              className="w-full bg-canvas border border-border-hairline rounded-lg px-2.5 py-2 text-xs font-mono text-ink focus:border-lapis focus:outline-none"
            >
              {CONTEXT_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label} tokens
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Result Strip + Editable Multipliers */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
          <div className="lg:col-span-5 bg-canvas border border-border-hairline rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div>
                <div className="text-xs text-ink-muted inline-flex items-center gap-1">
                  Estimated Single-Stream Decode · {estimate.formula.offloadMode}
                  <Hint termKey="tok-s" />
                </div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-mono text-4xl font-semibold text-ink tabular-nums">
                    ~{estimate.estTokensPerSec ?? '—'}
                  </span>
                  <span className="font-mono text-xs text-ink-muted">tok/s</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border-hairline/70 text-xs">
                <div>
                  <div className="text-[10px] text-ink-muted">Est. Prefill</div>
                  <div className="font-mono font-semibold text-ink tabular-nums mt-0.5">
                    {estimate.estPrefillTokensPerSec ? `~${estimate.estPrefillTokensPerSec}` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-ink-muted inline-flex items-center gap-1">
                    TTFT (4K) <Hint termKey="latency" />
                  </div>
                  <div className="font-mono font-semibold text-ink tabular-nums mt-0.5">
                    {estimate.estTtft4kSec !== null ? `~${estimate.estTtft4kSec}s` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-ink-muted">Est. Quality</div>
                  <div className="font-mono font-semibold text-ink tabular-nums mt-0.5">
                    {estimate.qualityRetentionPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              <div className="text-xs text-ink-secondary">
                Realistic tier: <strong className="text-ink font-medium">{estimate.localUseCaseTier}</strong> ·{' '}
                {estimate.fit}
              </div>
            </div>

            <div className="pt-3 border-t border-border-hairline space-y-1.5 text-xs">
              <div className="text-ink-muted">
                Memory: <span className="font-mono text-ink tabular-nums">{estimate.totalVramGb} GB VRAM</span>
                {estimate.engramRamGb > 0 ? (
                  <span className="font-mono text-ink-secondary tabular-nums">
                    {' '}
                    + {estimate.engramRamGb} GB DDR
                  </span>
                ) : null}{' '}
                <span className="font-mono text-ink-muted tabular-nums">
                  ({estimate.kvCacheGb} GB {estimate.formula.kvQuantLabel} @ {formatContext(contextLength)})
                </span>
              </div>
              <div className="text-ink-muted">
                Best community engines:{' '}
                <span className="text-ink font-medium">{estimate.suggestedEngines.join(' · ')}</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-canvas border border-border-hairline rounded-xl p-5 space-y-4">
            <MoreDetail id="engines-calculator-formula" label="More detail: how the speed formula & calibration work">
            <div className="text-xs font-semibold text-ink mb-2">
              Formula Breakdown (Bandwidth-Bound Decode Model)
            </div>
            <div className="font-mono text-[11px] sm:text-xs text-ink-secondary leading-relaxed bg-surface border border-border-hairline rounded-lg px-3.5 py-2.5 overflow-x-auto tabular-nums">
              ({estimate.formula.bandwidthGbps} GB/s × {estimate.formula.hwUtilization} hw ×{' '}
              {estimate.formula.engineMultiplier} eng × {estimate.formula.offloadFactor} mem ×{' '}
              {estimate.formula.speculativeMultiplier} spec) ÷ {estimate.formula.activeBytesGb} GB/tok ={' '}
              <strong className="text-ink">~{estimate.estTokensPerSec} tok/s</strong>
            </div>

            {/* Interactive Calibration Sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor="slider-eng" className="text-ink-secondary">
                    Engine multiplier ({selectedEngine.name})
                  </label>
                  <span className="font-mono font-medium text-ink tabular-nums">
                    {currentEngineMult.toFixed(2)}×
                  </span>
                </div>
                <input
                  id="slider-eng"
                  type="range"
                  min={0.6}
                  max={1.75}
                  step={0.02}
                  value={currentEngineMult}
                  onChange={(e) => onChangeEngineMultiplier(selectedEngine.id, Number(e.target.value))}
                  className="w-full accent-lapis cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor="slider-hw" className="text-ink-secondary">
                    HW bandwidth util. ({selectedHw.shortLabel})
                  </label>
                  <span className="font-mono font-medium text-ink tabular-nums">
                    {currentHwUtil.toFixed(2)}
                  </span>
                </div>
                <input
                  id="slider-hw"
                  type="range"
                  min={0.3}
                  max={0.9}
                  step={0.02}
                  value={currentHwUtil}
                  onChange={(e) => onChangeHwUtil(selectedHw.id, Number(e.target.value))}
                  className="w-full accent-lapis cursor-pointer"
                />
              </div>
            </div>

            <label className="inline-flex items-start gap-2 text-xs text-ink-secondary cursor-pointer select-none leading-snug">
              <input
                type="checkbox"
                checked={enableSpeculative}
                onChange={(e) => onToggleSpeculative(e.target.checked)}
                className="accent-lapis mt-0.5"
              />
              <span>
                <GlossaryTrigger termKey="mtp">Include paradigm-specific speculative decoding factor</GlossaryTrigger> (currently{' '}
                <strong className="font-mono text-ink tabular-nums">
                  {estimate.formula.speculativeMultiplier.toFixed(2)}×
                </strong>{' '}
                · {estimate.formula.drafterLabel ?? 'None'} — see Matrix &gt; Drafters &amp; MTP for coding vs batch 32+ ranges)
              </span>
            </label>
            </MoreDetail>
          </div>
        </div>
      </section>

      {/* Hardware Performance Index Table */}
      <section className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-medium text-ink">
              Hardware Performance Index for {selectedModel.shortName}
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Spanning home desktop GPUs and unified-memory boxes up to datacenter serving nodes. Click any row to set as active hardware.
            </p>
            <WhyCompared className="mt-2">
              Every row estimates the same model at the same quant and context, so differences come from your hardware’s
              memory capacity and bandwidth — not from model choice.
            </WhyCompared>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-ink-muted tabular-nums">
              {allHardwareProfiles.length} profiles
            </span>
            <CollapseButton id="engines-hw-table" label="hardware performance index" />
          </div>
        </div>
        {hardwareTableOpen && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="border-b border-border-hairline bg-canvas/80 text-[11px] font-semibold text-ink-muted">
                <th className="py-2.5 px-5">Hardware</th>
                <th className="py-2.5 px-3 text-right">Mem / DDR</th>
                <th className="py-2.5 px-3 text-right">Peak BW</th>
                <th className="py-2.5 px-3">Placement Mode <Hint termKey="engram" /></th>
                <th className="py-2.5 px-3">Recommended Local / Serving Engines</th>
                <th className="py-2.5 px-3 text-right">Est. tok/s</th>
                <th className="py-2.5 px-5 text-right">Fit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline text-xs">
              {hardwareComparisonRows.map(({ hw, est }) => {
                const isSelected = hw.id === hardwareId;
                return (
                  <tr
                    key={hw.id}
                    onClick={() => onChangeHardware(hw.id)}
                    className={`transition-colors cursor-pointer ${
                      isSelected ? 'bg-lapis-soft/45' : 'hover:bg-canvas/80'
                    }`}
                  >
                    <td className="py-3 px-5">
                      <div className="font-semibold text-ink">{hw.label}</div>
                      <div className="text-[11px] text-ink-muted mt-0.5 max-w-[260px] truncate" title={hw.typicalUseCase}>
                        {hw.typicalUseCase}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                      {hw.isUnified ? `${hw.vramGb} GB unified` : `${hw.vramGb} / ${hw.hostRamGb} GB`}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                      {hw.bandwidthGbps} GB/s
                    </td>
                    <td className="py-3 px-3 text-ink-secondary whitespace-nowrap">
                      {est.formula.offloadMode}
                    </td>
                    <td className="py-3 px-3 text-ink-secondary">
                      {est.suggestedEngines.join(' · ')}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-ink whitespace-nowrap">
                      ~{est.estTokensPerSec}
                    </td>
                    <td className="py-3 px-5 text-right text-[11px] whitespace-nowrap">
                      {est.fit === 'Fits GPU' ? (
                        <span className="text-good-ink font-medium">● Fits GPU</span>
                      ) : est.fit === 'Fits w/ Offload' ? (
                        <span className="text-warn-ink font-medium">◐ Offload</span>
                      ) : (
                        <span className="text-ink-muted">▲ High-RAM / Multi-GPU</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {/* Quantization Quality Retention Guide */}
      <section className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-medium text-ink">
              Quantization Quality Retention &amp; Router Guide
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Indicative community retention ranges vs BF16 baseline (actual perplexity depends on calibration data and whether MoE routers stay high-precision).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-ink-muted">Click row to switch active quant</span>
            <CollapseButton id="engines-quant-guide" label="quantization quality guide" />
          </div>
        </div>
        {quantGuideOpen && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-border-hairline bg-canvas/80 text-[11px] font-semibold text-ink-muted">
                <th className="py-2.5 px-5">Format</th>
                <th className="py-2.5 px-3 text-right">Bits / Wt</th>
                <th className="py-2.5 px-3 text-right">Est. Retention</th>
                <th className="py-2.5 px-3">Typical PPL Delta</th>
                <th className="py-2.5 px-5">MoE &amp; Calibration Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline text-xs">
              {QUANT_PRESETS.map((q) => {
                const isSelected = q.id === quantId;
                return (
                  <tr
                    key={q.id}
                    onClick={() => onChangeQuant(q.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-lapis-soft/45' : 'hover:bg-canvas/80'
                    }`}
                  >
                    <td className="py-2.5 px-5 font-semibold text-ink whitespace-nowrap">{q.label}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary">
                      {q.bitsPerWeight.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-ink">
                      {q.qualityRetentionPct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                      {q.pplDeltaNote}
                    </td>
                    <td className="py-2.5 px-5 text-ink-secondary">{q.moeRouterNote ?? q.note}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {/* Live GitHub Runtime Release Tracker */}
      <section className="bg-surface border border-border-hairline rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-medium text-ink">
              Live Runtime Release Tracker
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Latest published tags from core runtimes via GitHub Releases API (30-min cache, shared request dedup, automatic rate-limit pause). Works anonymously — optional server <code className="font-mono text-[10.5px]">GITHUB_TOKEN</code> is only needed if self-hosting at scale.
            </p>
          </div>
          {releasesLoading && <span className="text-[11px] text-ink-muted">Checking releases…</span>}
        </div>
        {releasesRateLimited && (
          <div className="text-xs text-warn-ink bg-warn-bg border border-warn-border rounded-lg px-4 py-2">
            GitHub rate limit reached — pausing release checks automatically until the window resets
            {releasesCooldownUntilMs > nowMs
              ? ` (${formatWaitLabel(Math.ceil((releasesCooldownUntilMs - nowMs) / 1000))}).`
              : '.'}
          </div>
        )}
        {releasesData && releasesData.releases.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            {releasesData.releases.map((rel) => {
              const relHref = safeExternalHref(rel.url);
              const dateLabel = rel.publishedAt
                ? new Date(rel.publishedAt).toISOString().slice(0, 10)
                : '';
              return (
                <div
                  key={rel.id}
                  className="bg-canvas border border-border-hairline rounded-lg p-3 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{rel.name}</span>
                      {relHref && (
                        <a
                          href={relHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-ink-muted hover:text-lapis"
                          aria-label={`Open ${rel.name} latest release`}
                        >
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    <div className="font-mono text-xs text-lapis font-semibold mt-1 truncate">
                      {rel.tag}
                    </div>
                    {rel.highlights.length > 0 && (
                      <ul className="mt-1.5 space-y-1 text-[10.5px] text-ink-secondary leading-snug">
                        {rel.highlights.slice(0, 1).map((line) => (
                          <li key={line} className="line-clamp-2">
                            – {line}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="font-mono text-[10px] text-ink-muted pt-1.5 border-t border-border-hairline/70">
                    {dateLabel || rel.repo}
                  </div>
                </div>
              );
            })}
          </div>
        ) : IS_STATIC_BUILD ? (
          <div className="text-xs text-ink-muted bg-canvas border border-border-hairline rounded-lg px-4 py-3">
            Static / offline edition — live GitHub release tags run when hosting the Node server (<code className="font-mono text-[11px]">npm run dev</code>). All repository links in the 51-engine directory below work anytime.
          </div>
        ) : !releasesLoading ? (
          <div className="text-xs text-ink-muted bg-canvas border border-border-hairline rounded-lg px-4 py-3">
            Latest GitHub release tags are temporarily unavailable. Use the repository links in the engine directory below to check recent builds.
          </div>
        ) : null}
      </section>

      {/* Audited LLM Inference Engine Directory */}
      <section className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
        <div className="p-5 border-b border-border-hairline space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h3 className="font-serif text-lg font-medium text-ink inline-flex items-center gap-1.5">
                Inference Engine Directory
                <Hint termKey="index-mult" />
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Backed by the MIT-licensed repo registry <code className="font-mono text-[11px] text-ink">data/engines.json</code> (last audit {ENGINE_REGISTRY_META.lastAudited}, {ENGINE_CATALOG.length} entries). Open to community Pull Requests and Issue submissions — click any active engine to load its multiplier.
              </p>
              <p className="text-[11px] text-ink-secondary mt-1.5">
                In plain English: an inference engine is the software that loads the weights and turns memory bandwidth
                into tokens. Pick one that supports your GPU backend, quant formats, and offload strategy — the
                multiplier column is just a rough speed calibration.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showLegacy}
                  onChange={(e) => setShowLegacy(e.target.checked)}
                  className="accent-lapis"
                />
                Show legacy / archived
              </label>
              <CollapseButton id="engines-engine-dir" label="inference engine directory" />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Engine category filters">
              {ENGINE_CATEGORIES.filter((c) => showLegacy || c.id !== 'legacy').map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    categoryFilter === cat.id
                      ? 'bg-ink text-ink-contrast'
                      : 'bg-surface-muted/70 text-ink-secondary hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

          </div>

          <SmartSearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            ariaLabel="Search inference engines with fuzzy and exclusion operators"
            placeholder="Fuzzy search or reject: e.g. llamacpp, backend:metal -archived, format:gguf…"
            quickChips={[
              { label: '-archived', token: '-archived', tone: 'exclude' },
              { label: '-unverified', token: '-unverified', tone: 'exclude' },
              { label: 'status:verified', token: 'status:verified', tone: 'include' },
              { label: 'backend:metal', token: 'backend:metal', tone: 'include' },
              { label: 'backend:cuda', token: 'backend:cuda', tone: 'include' },
              { label: 'format:gguf', token: 'format:gguf', tone: 'include' },
            ]}
            syntaxExamples={[
              'llamacpp (fuzzy)',
              'backend:metal -unverified',
              'status:verified format:gguf',
              'sglang OR vllm',
            ]}
          />
        </div>

        {engineDirOpen && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[940px]">
            <thead>
              <tr className="border-b border-border-hairline bg-canvas/80 text-[11px] font-semibold text-ink-muted select-none">
                <th
                  className="py-2.5 px-5 cursor-pointer hover:text-ink whitespace-nowrap"
                  aria-sort={engineSortKey === 'name' ? (engineSortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  onClick={() => toggleEngineSort('name')}
                >
                  Engine &amp; Repository{renderEngineSortIcon('name')}
                </th>
                <th
                  className="py-2.5 px-3 cursor-pointer hover:text-ink whitespace-nowrap"
                  aria-sort={engineSortKey === 'status' ? (engineSortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  onClick={() => toggleEngineSort('status')}
                >
                  Audit &amp; License{renderEngineSortIcon('status')}
                </th>
                <th className="py-2.5 px-3">Backends &amp; Formats</th>
                <th
                  className="py-2.5 px-3 text-right cursor-pointer hover:text-ink whitespace-nowrap"
                  aria-sort={engineSortKey === 'repos' ? (engineSortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  onClick={() => toggleEngineSort('repos')}
                >
                  HF Repos{renderEngineSortIcon('repos')}
                </th>
                <th
                  className="py-2.5 px-3 text-right cursor-pointer hover:text-ink whitespace-nowrap"
                  aria-sort={engineSortKey === 'mult' ? (engineSortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  onClick={() => toggleEngineSort('mult')}
                >
                  Index Mult.{renderEngineSortIcon('mult')}
                </th>
                <th className="py-2.5 px-5">Capabilities &amp; Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline text-xs">
              {filteredEngines.map((eng) => {
                const isSelected = eng.id === engineId;
                const mult = customEngineMultipliers[eng.id] ?? eng.defaultMultiplier;
                const liveRepoCount = eng.formats.reduce(
                  (sum, fmt) => sum + (formatCountMap.get(fmt.toLowerCase()) ?? 0),
                  0
                );
                const repoHref = safeExternalHref(eng.repoUrl ?? null);
                return (
                  <tr
                    key={eng.id}
                    onClick={() => {
                      if (eng.category !== 'legacy') onChangeEngine(eng.id);
                    }}
                    className={`transition-colors ${
                      eng.category !== 'legacy' ? 'cursor-pointer' : 'opacity-70'
                    } ${isSelected ? 'bg-lapis-soft/45' : 'hover:bg-canvas/80'}`}
                  >
                    <td className="py-3 px-5 max-w-[230px]">
                      <div className="font-semibold text-ink flex items-center gap-1.5">
                        <span>{eng.name}</span>
                        {repoHref && (
                          <a
                            href={repoHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-ink-muted hover:text-lapis"
                            aria-label={`Open ${eng.name} repository`}
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-ink-muted truncate mt-0.5">{eng.repo}</div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex flex-wrap gap-x-1.5 text-[11px] font-medium">
                        {eng.status.map((s) => (
                          <span key={s} className={STATUS_STYLE[s]}>
                            {s}
                          </span>
                        ))}
                      </div>
                      <div className="text-[11px] text-ink-muted mt-0.5">{eng.license}</div>
                    </td>
                    <td className="py-3 px-3 max-w-[200px]">
                      <div className="text-[11px] text-ink truncate">{eng.backends.join(', ')}</div>
                      <div className="font-mono text-[10px] text-ink-muted mt-0.5">
                        {eng.formats.join(' · ')}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                      {liveData?.sources.huggingface.ok && liveRepoCount > 0 ? liveRepoCount : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-ink whitespace-nowrap">
                      {mult.toFixed(2)}×
                    </td>
                    <td className="py-3 px-5 max-w-[300px]">
                      <div className="text-ink-secondary leading-snug">{eng.summary}</div>
                      {(eng.supportsOffload || eng.supportsSpeculative || eng.note) && (
                        <div className="text-[10.5px] text-ink-muted mt-1">
                          {[
                            eng.supportsOffload ? 'Tiered offload' : null,
                            eng.supportsSpeculative ? 'Speculative drafting' : null,
                            eng.note ?? null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                      {eng.modelAffinity.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 mt-1.5">
                          {eng.modelAffinity.slice(0, 4).map((aff) => {
                            const isUniversal = aff.toLowerCase() === 'universal';
                            if (isUniversal) {
                              return (
                                <span
                                  key={aff}
                                  className="px-1.5 py-0.5 rounded border border-border-hairline bg-canvas text-[10px] text-ink-muted"
                                >
                                  {aff}
                                </span>
                              );
                            }
                            const target: AtlasLinkTarget = { tab: 'catalog', q: aff };
                            return (
                              <a
                                key={aff}
                                href={buildAtlasHref(target)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (onNavigate && isPlainLeftClick(e)) {
                                    e.preventDefault();
                                    onNavigate(target);
                                  }
                                }}
                                title={`Explore ${aff} models in Master View`}
                                className="px-1.5 py-0.5 rounded border border-lapis/20 bg-lapis-soft/60 text-[10px] text-lapis hover:border-lapis/60 hover:underline underline-offset-2"
                              >
                                {aff}
                              </a>
                            );
                          })}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
        <div className="px-5 py-3 border-t border-border-hairline bg-canvas/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span>When deploying any engine locally, build from audited, pinned source commits rather than opaque prebuilt installers or unattended scripts.</span>
          <span className="font-mono text-[10.5px]">MIT · PRs welcome at data/engines.json</span>
        </div>
      </section>

      {/* Strictly Opt-in Rising Engine Radar */}
      <section className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <div className="text-[11px] font-mono text-ink-muted mb-0.5">
              Optional Discovery · Off by Default
            </div>
            <h3 className="font-serif text-lg font-medium text-ink">
              Engine Radar (Public GitHub &amp; Codeberg)
            </h3>
            <p className="text-xs text-ink-secondary leading-relaxed mt-1">
              Runs narrow, read-only public searches for recently active projects (<code className="font-mono text-[11px]">gfx1151</code>, <code className="font-mono text-[11px]">strix halo</code>, <code className="font-mono text-[11px]">moe offload</code>, <code className="font-mono text-[11px]">nvfp4</code>, <code className="font-mono text-[11px]">dflash2</code>, <code className="font-mono text-[11px]">gguf</code>) only when you click scan. Never executes remote code and never auto-edits <code className="font-mono text-[11px]">data/engines.json</code>.
            </p>
            <p className="text-[11px] text-ink-muted mt-1.5">
              No GitHub token needed for personal use — results are cached for 30 min, repeat refreshes wait 5 min, and rate limits pause queries automatically. An optional read-only server <code className="font-mono text-[10.5px]">GITHUB_TOKEN</code> is only needed if hosting publicly at scale.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {radarData && (
              <button
                type="button"
                onClick={() => void handleScanRadar(true)}
                disabled={radarLoading || radarWaitSeconds > 0}
                title={
                  radarWaitSeconds > 0
                    ? `Throttled to protect public APIs — available in ${formatWaitLabel(radarWaitSeconds)}`
                    : 'Run a fresh public search'
                }
                className="px-3 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                {radarWaitSeconds > 0
                  ? `${radarRateLimited ? 'Paused' : 'Wait'} ${formatWaitLabel(radarWaitSeconds)}`
                  : 'Refresh'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleScanRadar(false)}
              disabled={IS_STATIC_BUILD || radarLoading || (radarRateLimited && !radarData?.cached && radarWaitSeconds > 0)}
              title={IS_STATIC_BUILD ? 'Engine Radar requires running the local Node server (npm run dev).' : undefined}
              className="px-3.5 py-1.5 rounded-lg bg-ink text-ink-contrast text-xs font-medium hover:bg-ink-hover disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              {IS_STATIC_BUILD
                ? 'Requires local server'
                : radarLoading
                ? 'Scanning public repos…'
                : radarData
                ? 'Show cached scan'
                : 'Scan rising repos (opt-in)'}
            </button>
          </div>
        </div>

        {radarError && (
          <div className="text-xs text-warn-ink bg-warn-bg border border-warn-border rounded-lg px-4 py-2.5">
            {radarError}
            {radarRateLimited && radarWaitSeconds > 0 ? ` (${formatWaitLabel(radarWaitSeconds)} remaining.)` : ''}
          </div>
        )}

        {radarData && radarData.candidates.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
              <span>
                Found {radarData.candidates.length} candidates ·{' '}
                {radarData.candidates.filter((c) => !c.alreadyInRegistry).length} not yet in registry · all start <strong className="text-ink">UNVERIFIED</strong>
                {radarData.cached ? ' · served from 30-min cache' : ''}
              </span>
              <span>
                {radarData.usingToken
                  ? 'Using server GITHUB_TOKEN (5,000 req/hr)'
                  : 'Anonymous mode — no token required (cached 30 min)'}
              </span>
            </div>

            <div className="border border-border-hairline rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[780px] text-xs">
                  <thead>
                    <tr className="bg-canvas/80 border-b border-border-hairline text-[11px] font-semibold text-ink-muted">
                      <th className="py-2.5 px-4">Repository</th>
                      <th className="py-2.5 px-3">Signal</th>
                      <th className="py-2.5 px-3 text-right">Stars</th>
                      <th className="py-2.5 px-3">License &amp; Status</th>
                      <th className="py-2.5 px-4 text-right">Contribute</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {radarData.candidates.map((cand) => {
                      const href = safeExternalHref(cand.url);
                      const isCopied = copiedRepo === cand.repo;
                      return (
                        <tr key={`${cand.source}:${cand.repo}`} className="hover:bg-canvas/70 transition-colors">
                          <td className="py-2.5 px-4 max-w-[300px]">
                            <div className="flex items-center gap-1.5 font-semibold text-ink">
                              <span>{cand.repo}</span>
                              {href && (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-ink-muted hover:text-lapis"
                                  aria-label={`Open ${cand.repo}`}
                                >
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                </a>
                              )}
                              {cand.alreadyInRegistry && (
                                <span className="text-[10px] font-mono text-good-ink">in registry</span>
                              )}
                            </div>
                            {cand.description && (
                              <div className="text-[11px] text-ink-muted line-clamp-1 mt-0.5">{cand.description}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-ink-secondary whitespace-nowrap">
                            {cand.queryTag}
                            <div className="text-[10px] text-ink-muted">{cand.source}{cand.language ? ` · ${cand.language}` : ''}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink">
                            {cand.stars}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-[11px]">
                            <span
                              className={
                                cand.liveness === 'ACTIVE'
                                  ? 'text-good-ink font-medium'
                                  : 'text-warn-ink font-medium'
                              }
                            >
                              {cand.liveness}
                            </span>
                            <span className="text-ink-muted"> · {cand.license ?? 'No SPDX'}</span>
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void handleCopyCandidateJson(cand)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border-hairline bg-canvas text-[11px] text-ink-secondary hover:text-ink cursor-pointer"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3 h-3 text-good-ink" aria-hidden="true" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                  Copy JSON
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
