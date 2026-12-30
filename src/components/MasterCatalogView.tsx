import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, ExternalLink, X } from 'lucide-react';
import veracityMeta from '../../data/veracity.json';
import { Hint } from './ProgressiveDisclosure';
import { AccessIcon, OriginIcon, TabIcon } from './AtlasIcons';
import { WEIGHT_CLASSES } from '../data/moeAtlas';
import type {
  CuratedModel,
  HardwareId,
  HardwareTarget,
  LiveCatalogPayload,
  ModelAccess,
  ModelDerivation,
  ModelModality,
  ModelOriginKind,
  ProvenanceKind,
  QuantId,
  UnifiedModelRow,
  WeightClassId,
} from '../types/atlas';
import {
  ACCESS_DESCRIPTIONS,
  ACCESS_LABELS,
  ACCESS_ORDER,
  MODALITY_LABELS,
  PROVENANCE_LABELS,
  PROVENANCE_STYLES,
} from '../utils/access';
import {
  formatDerivationLine,
  needsOriginCallout,
  ORIGIN_BADGE_STYLES,
  ORIGIN_DESCRIPTIONS,
  ORIGIN_LABELS,
  ORIGIN_SHORT_LABELS,
} from '../utils/derivation';
import {
  buildUnifiedCatalog,
  formatContext,
  formatParams,
  formatPrice,
  safeExternalHref,
} from '../utils/quantMath';
import {
  buildAtlasHref,
  extractBaseQueryToken,
  isPlainLeftClick,
  resolveLineageForFamily,
  type AtlasLinkTarget,
} from '../utils/atlasLinks';
import { matchFuzzyQuery, parseSearchQuery } from '../utils/fuzzySearch';
import { SmartSearchBar } from './SmartSearchBar';

type AccessFacet = 'all' | ModelAccess;
type WeightFacet = 'all' | WeightClassId | 'undisclosed';
type SourceFacet = 'all' | 'curated' | 'live';
type OriginFacet = 'all' | 'original' | 'derived-any' | 'joint-or-cross' | 'quant-repack' | 'unknown';
type CatalogSortKey = 'default' | 'name' | 'family' | 'class' | 'params' | 'context' | 'price' | 'source';

const SORT_LABELS: Record<Exclude<CatalogSortKey, 'default'>, string> = {
  name: 'Model',
  family: 'Family',
  class: 'Class / Modality',
  params: 'Params',
  context: 'Context',
  price: '$/1M Blend',
  source: 'Source',
};

const SOURCE_ORDER: Record<UnifiedModelRow['originType'], number> = {
  'curated+live': 0,
  curated: 1,
  openrouter: 2,
  huggingface: 3,
};

interface MasterCatalogViewProps {
  curatedModels: CuratedModel[];
  liveData: LiveCatalogPayload | null;
  isLoadingLive: boolean;
  onOpenCuratedManager: () => void;
  onCompareModel: (curatedId: string) => void;
  onNavigate?: (target: AtlasLinkTarget) => void;
  linkSeed?: { nonce: number; target: AtlasLinkTarget } | null;
  quantId: QuantId;
  contextLength: number;
  hardwareId: HardwareId;
  engineId: string;
  enableSpeculative: boolean;
  customEngineMultipliers: Record<string, number>;
  customHwUtil: Record<string, number>;
  customHardwareProfiles: HardwareTarget[];
}

function formatUtcStamp(iso?: string | null): string {
  if (!iso) return 'not recorded';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'not recorded';
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

const ACCESS_FACETS: Array<{ id: AccessFacet; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'local-open', label: 'Local' },
  { id: 'api-open', label: 'Open' },
  { id: 'closed-api', label: 'Closed' },
];

function ProvenanceBadge({
  kind,
  label,
  title,
}: {
  kind: ProvenanceKind;
  label?: string;
  title?: string;
}) {
  return (
    <span
      title={title ?? `${label ? `${label}: ` : ''}${PROVENANCE_LABELS[kind]}`}
      className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-mono leading-none whitespace-nowrap ${PROVENANCE_STYLES[kind]}`}
    >
      {label ? `${label}: ` : ''}
      {PROVENANCE_LABELS[kind]}
    </span>
  );
}

function AccessBadge({ access }: { access: ModelAccess }) {
  const tone =
    access === 'local-open'
      ? 'bg-good-bg text-good-ink border-good-border'
      : access === 'api-open'
      ? 'bg-info-bg text-info-ink border-info-border'
      : 'bg-surface-muted text-ink-secondary border-border-hairline';
  return (
    <span
      title={ACCESS_DESCRIPTIONS[access]}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium leading-none whitespace-nowrap ${tone}`}
    >
      <AccessIcon access={access} />
      {ACCESS_LABELS[access]}
    </span>
  );
}

function OriginBadge({ derivation }: { derivation: ModelDerivation }) {
  const kind: ModelOriginKind = derivation.kind;
  return (
    <span
      title={`${ORIGIN_LABELS[kind]}${derivation.inferred ? ' (inferred from ID)' : ''}: ${derivation.note ?? ORIGIN_DESCRIPTIONS[kind]}`}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium leading-none whitespace-nowrap ${ORIGIN_BADGE_STYLES[kind]}`}
    >
      <OriginIcon kind={kind} />
      {ORIGIN_SHORT_LABELS[kind]}
      {derivation.inferred && kind !== 'unknown' ? '*' : ''}
    </span>
  );
}

function isCuratedRow(row: UnifiedModelRow): boolean {
  return row.originType === 'curated' || row.originType === 'curated+live';
}

export const MasterCatalogView: React.FC<MasterCatalogViewProps> = ({
  curatedModels,
  liveData,
  isLoadingLive,
  onOpenCuratedManager,
  onCompareModel,
  onNavigate,
  linkSeed,
  quantId,
  contextLength,
  hardwareId,
  engineId,
  enableSpeculative,
  customEngineMultipliers,
  customHwUtil,
  customHardwareProfiles,
}) => {
  const [accessFilter, setAccessFilter] = useState<AccessFacet>('all');
  const [familyFilter, setFamilyFilter] = useState<string>('all');
  const [weightFilter, setWeightFilter] = useState<WeightFacet>('all');
  const [modalityFilter, setModalityFilter] = useState<'all' | ModelModality>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFacet>('all');
  const [originFilter, setOriginFilter] = useState<OriginFacet>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<CatalogSortKey>('default');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!linkSeed) return;
    const t = linkSeed.target;
    if (t.q !== undefined) setSearchQuery(t.q);
    if (t.family !== undefined) setFamilyFilter(t.family || 'all');
    if (t.origin !== undefined) setOriginFilter((t.origin as OriginFacet) || 'all');
    if (t.access !== undefined) setAccessFilter((t.access as AccessFacet) || 'all');
    if (t.source !== undefined) setSourceFilter((t.source as SourceFacet) || 'all');
    setCollapsedSections({});
  }, [linkSeed]);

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

  const curatorById = useMemo(() => {
    const map = new Map<string, CuratedModel>();
    for (const cm of curatedModels) map.set(cm.id, cm);
    return map;
  }, [curatedModels]);

  const accessCounts = useMemo(() => {
    const counts: Record<ModelAccess, number> = {
      'local-open': 0,
      'api-open': 0,
      'closed-api': 0,
    };
    for (const row of unifiedRows) counts[row.access] += 1;
    return counts;
  }, [unifiedRows]);

  const familyOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of unifiedRows) counts.set(row.family, (counts.get(row.family) ?? 0) + 1);
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([family, count]) => ({ family, count }));
  }, [unifiedRows]);

  const parsedQuery = useMemo(() => parseSearchQuery(searchQuery), [searchQuery]);
  const hasSearchQuery = parsedQuery.includes.length > 0 || parsedQuery.excludes.length > 0;

  const { filteredRows, scoreMap } = useMemo(() => {
    const scores = new Map<string, number>();
    const rows = unifiedRows.filter((row) => {
      if (accessFilter !== 'all' && row.access !== accessFilter) return false;
      if (familyFilter !== 'all' && row.family !== familyFilter) return false;
      if (weightFilter === 'undisclosed' && row.weightClass !== null) return false;
      if (weightFilter !== 'all' && weightFilter !== 'undisclosed' && row.weightClass !== weightFilter) {
        return false;
      }
      if (modalityFilter !== 'all' && row.modality !== modalityFilter) return false;
      if (sourceFilter === 'curated' && !isCuratedRow(row)) return false;
      if (sourceFilter === 'live' && isCuratedRow(row) && row.originType !== 'curated+live') return false;
      if (originFilter === 'original' && row.derivation.kind !== 'original') return false;
      if (originFilter === 'derived-any' && !needsOriginCallout(row.derivation)) return false;
      if (
        originFilter === 'joint-or-cross' &&
        row.derivation.kind !== 'joint-collab' &&
        row.derivation.kind !== 'cross-maker-derivative'
      ) {
        return false;
      }
      if (originFilter === 'quant-repack' && row.derivation.kind !== 'quant-repack') return false;
      if (originFilter === 'unknown' && row.derivation.kind !== 'unknown') return false;
      if (hasSearchQuery) {
        const res = matchFuzzyQuery(parsedQuery, {
          primary: `${row.displayName} ${row.openrouterId ?? ''} ${row.huggingfaceId ?? ''}`,
          text: [
            row.family,
            row.provider ?? '',
            row.hosting ?? '',
            row.licenseNote ?? '',
            row.license ?? '',
            row.formats.join(' '),
            ACCESS_LABELS[row.access],
            ORIGIN_LABELS[row.derivation.kind],
            ORIGIN_SHORT_LABELS[row.derivation.kind],
            row.derivation.baseModel ?? '',
            row.derivation.baseMaker ?? '',
            row.derivation.note ?? '',
            row.isMoE ? 'moe sparse' : 'dense',
            row.originType,
          ].join(' '),
          fields: {
            family: row.family,
            maker: `${row.provider ?? ''} ${row.derivation.baseMaker ?? ''}`,
            provider: row.provider ?? '',
            hosting: row.hosting ?? '',
            origin: `${row.derivation.kind} ${ORIGIN_LABELS[row.derivation.kind]} ${ORIGIN_SHORT_LABELS[row.derivation.kind]} ${needsOriginCallout(row.derivation) ? 'derived' : 'original'}`,
            base: `${row.derivation.baseModel ?? ''} ${row.derivation.baseMaker ?? ''}`,
            access: `${row.access} ${ACCESS_LABELS[row.access]}`,
            format: row.formats.join(' '),
            formats: row.formats.join(' '),
            license: `${row.license ?? ''} ${row.licenseNote ?? ''}`,
            source: row.originType,
            modality: row.modality,
            class: row.weightClass ?? 'undisclosed',
            type: row.isMoE ? 'moe sparse' : 'dense',
          },
        });
        if (!res.matched) return false;
        scores.set(row.key, res.score);
      }
      return true;
    });
    return { filteredRows: rows, scoreMap: scores };
  }, [
    unifiedRows,
    accessFilter,
    familyFilter,
    weightFilter,
    modalityFilter,
    sourceFilter,
    originFilter,
    hasSearchQuery,
    parsedQuery,
  ]);

  const toggleSort = (key: Exclude<CatalogSortKey, 'default'>) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'family' || key === 'class' || key === 'price' || key === 'source' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: Exclude<CatalogSortKey, 'default'>) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 inline ml-1 opacity-45" aria-hidden="true" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1 text-lapis" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1 text-lapis" aria-hidden="true" />
    );
  };

  const groupedRows = useMemo(() => {
    const groups: Record<ModelAccess, UnifiedModelRow[]> = {
      'local-open': [],
      'api-open': [],
      'closed-api': [],
    };
    const getSortVal = (row: UnifiedModelRow): string | number | null => {
      switch (sortKey) {
        case 'name':
          return row.displayName.toLowerCase();
        case 'family':
          return row.family.toLowerCase();
        case 'class':
          return row.weightClass ?? null;
        case 'params':
          return row.totalB;
        case 'context':
          return row.contextLength;
        case 'price':
          return row.blendedPricePerM;
        case 'source':
          return SOURCE_ORDER[row.originType];
        case 'default':
        default:
          return null;
      }
    };

    for (const row of filteredRows) groups[row.access].push(row);
    for (const key of ACCESS_ORDER) {
      groups[key].sort((a, b) => {
        if (sortKey === 'default') {
          if (hasSearchQuery) {
            const sa = scoreMap.get(a.key) ?? 0;
            const sb = scoreMap.get(b.key) ?? 0;
            if (sb !== sa) return sb - sa;
          }
          const at = a.totalB ?? -1;
          const bt = b.totalB ?? -1;
          if (bt !== at) return bt - at;
          return a.displayName.localeCompare(b.displayName);
        }
        const va = getSortVal(a);
        const vb = getSortVal(b);
        if (va === null && vb === null) return a.displayName.localeCompare(b.displayName);
        if (va === null) return 1;
        if (vb === null) return -1;
        if (typeof va === 'string' && typeof vb === 'string') {
          const cmp = va.localeCompare(vb);
          return cmp !== 0 ? (sortDir === 'asc' ? cmp : -cmp) : a.displayName.localeCompare(b.displayName);
        }
        const diff = Number(va) - Number(vb);
        return diff !== 0 ? (sortDir === 'asc' ? diff : -diff) : a.displayName.localeCompare(b.displayName);
      });
    }
    return groups;
  }, [filteredRows, hasSearchQuery, scoreMap, sortKey, sortDir]);

  const visibleSections = ACCESS_ORDER.filter(
    (access) => accessFilter === 'all' || access === accessFilter
  );

  const activeFilterCount =
    (accessFilter !== 'all' ? 1 : 0) +
    (familyFilter !== 'all' ? 1 : 0) +
    (weightFilter !== 'all' ? 1 : 0) +
    (modalityFilter !== 'all' ? 1 : 0) +
    (sourceFilter !== 'all' ? 1 : 0) +
    (originFilter !== 'all' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const resetFilters = () => {
    setAccessFilter('all');
    setFamilyFilter('all');
    setWeightFilter('all');
    setModalityFilter('all');
    setSourceFilter('all');
    setOriginFilter('all');
    setSearchQuery('');
  };

  const toggleSection = (access: ModelAccess) => {
    setCollapsedSections((prev) => ({ ...prev, [access]: !prev[access] }));
  };

  const allCollapsed = ACCESS_ORDER.every((a) => collapsedSections[a]);
  const toggleAllSections = () => {
    if (allCollapsed) {
      setCollapsedSections({});
    } else {
      const next: Record<string, boolean> = {};
      for (const a of ACCESS_ORDER) next[a] = true;
      setCollapsedSections(next);
    }
  };

  const WELCOME_KEY = 'atlas-master-welcome-dismissed-v1';
  const [welcomeDismissed, setWelcomeDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(WELCOME_KEY) === '1';
    } catch {
      return false;
    }
  });

  const setWelcomeHidden = (hidden: boolean) => {
    setWelcomeDismissed(hidden);
    try {
      if (hidden) localStorage.setItem(WELCOME_KEY, '1');
      else localStorage.removeItem(WELCOME_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const SECTION_GUIDE: Array<{
    tab: 'catalog' | 'map' | 'compare' | 'matrix' | 'qwen' | 'top' | 'engines';
    label: string;
    desc: string;
  }> = [
    {
      tab: 'catalog',
      label: 'Master View',
      desc: 'Browse, sort, and filter every local, open-weight, and closed model in one place — and spot derivatives via Origin tags.',
    },
    {
      tab: 'map',
      label: 'Architecture Map',
      desc: 'Plot total vs. active size to quickly see which sparse models deliver big knowledge on less compute.',
    },
    {
      tab: 'compare',
      label: 'Compare',
      desc: 'Put two peers side by side or group models by weight class to inspect real memory, speed, and design trade-offs.',
    },
    {
      tab: 'matrix',
      label: 'Matrix',
      desc: 'See which models share key techniques — compressed attention, memory offload, looped depth, and drafters.',
    },
    {
      tab: 'qwen',
      label: 'Lineages',
      desc: 'Follow how major model families evolved across versions and separate original releases from derived branches.',
    },
    {
      tab: 'top',
      label: 'Top Lists',
      desc: 'Rank live models by cost-to-value, context window, family summary, and fit on your saved hardware.',
    },
    {
      tab: 'engines',
      label: 'Engines',
      desc: 'Pick an inference runtime, quant, and hardware rig to estimate VRAM usage, memory offload, and tok/s speed.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Plain-English welcome & section guide */}
      {!welcomeDismissed && (
        <section
          aria-label="Welcome and section guide"
          className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              <h2 className="font-serif text-lg sm:text-xl font-medium text-ink tracking-tight">
                Welcome — what each section is for
              </h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                This atlas helps you tell what a model actually is, how big it runs, whether it is original or built
                on someone else’s weights, and what hardware fits it. Click any section below to jump straight there,
                or tap any <span className="font-medium text-ink">i</span> icon for a plain-English hint.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWelcomeHidden(true)}
              aria-label="Hide welcome section guide"
              title="Hide section guide"
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {SECTION_GUIDE.map((item) => {
              const isCurrent = item.tab === 'catalog';
              return (
                <a
                  key={item.tab}
                  href={buildAtlasHref({ tab: item.tab })}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    if (!isCurrent && onNavigate) onNavigate({ tab: item.tab });
                  }}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`group rounded-lg border p-3 transition-colors block ${
                    isCurrent
                      ? 'bg-lapis-soft/60 border-lapis/30'
                      : 'bg-canvas border-border-hairline hover:border-border-strong'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-semibold inline-flex items-center gap-1.5 ${isCurrent ? 'text-lapis' : 'text-ink group-hover:text-lapis'}`}>
                      <TabIcon tab={item.tab} className={`w-3.5 h-3.5 shrink-0 ${isCurrent ? 'opacity-90' : 'opacity-65'}`} />
                      {item.label}
                    </span>
                    {isCurrent ? (
                      <span className="text-[10px] font-medium text-lapis">You are here</span>
                    ) : (
                      <ArrowRight className="w-3 h-3 text-ink-muted group-hover:text-lapis transition-colors" aria-hidden="true" />
                    )}
                  </div>
                  <p className="text-[11px] text-ink-secondary leading-relaxed mt-1">{item.desc}</p>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* Summary strip */}
      <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <h2 className="font-serif text-xl sm:text-2xl font-medium text-ink tracking-tight">
              Unified Master View
            </h2>
            <p className="text-xs text-ink-secondary leading-relaxed">
              Local-open, API-open open-weight, and closed cloud reference entries in one faceted table. Curated
              entries and live snapshot rows are merged through the shared unified catalog builder, with
              field-level provenance markers.
            </p>
          </div>
          <div className="text-[11px] text-ink-muted text-right space-y-1">
            <div>
              Catalog data:{' '}
              {isLoadingLive && !liveData
                ? 'loading…'
                : liveData?.fetchedAt
                ? `snapshot (${formatUtcStamp(liveData.fetchedAt)})`
                : 'curated baseline'}
            </div>
            <div>
              Last veracity checked:{' '}
              <span className="font-mono tabular-nums text-ink-secondary">
                {formatUtcStamp(veracityMeta.lastCheckedAt)}
              </span>
            </div>
            <div className="flex items-center justify-end gap-3">
              {welcomeDismissed && (
                <button
                  type="button"
                  onClick={() => setWelcomeHidden(false)}
                  className="text-ink-secondary hover:text-ink underline cursor-pointer"
                >
                  Show section guide
                </button>
              )}
              <button
                type="button"
                onClick={onOpenCuratedManager}
                className="text-lapis hover:underline cursor-pointer"
              >
                Curated list: {curatedModels.length} entries (edit)
              </button>
            </div>
          </div>
        </div>

      </div>

      {/* Facet bar */}
      <div className="bg-surface border border-border-hairline rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-1 p-1 bg-surface-muted rounded-lg"
            role="group"
            aria-label="Filter by access type"
          >
            {ACCESS_FACETS.map((f) => {
              const count =
                f.id === 'all'
                  ? unifiedRows.length
                  : accessCounts[f.id as ModelAccess];
              const active = accessFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAccessFilter(f.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-all ${
                    active ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {f.label}
                  <span className="ml-1 font-mono text-[10px] text-ink-muted tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by family"
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value)}
              className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
            >
              <option value="all">All Families</option>
              {familyOptions.map(({ family, count }) => (
                <option key={family} value={family}>
                  {family} ({count})
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by weight class"
              value={weightFilter}
              onChange={(e) => setWeightFilter(e.target.value as WeightFacet)}
              className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
            >
              <option value="all">All Weight Classes</option>
              {WEIGHT_CLASSES.map((wc) => (
                <option key={wc.id} value={wc.id}>
                  {wc.label}
                </option>
              ))}
              <option value="undisclosed">Undisclosed / API-only</option>
            </select>
            <select
              aria-label="Filter by modality"
              value={modalityFilter}
              onChange={(e) => setModalityFilter(e.target.value as 'all' | ModelModality)}
              className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
            >
              <option value="all">All Modalities</option>
              <option value="text">Text</option>
              <option value="multimodal">Multimodal</option>
            </select>
            <select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as SourceFacet)}
              className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
            >
              <option value="all">Curated + Live</option>
              <option value="curated">Curated only</option>
              <option value="live">Live snapshot rows</option>
            </select>
            <select
              aria-label="Filter by origin or derivation"
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value as OriginFacet)}
              className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
            >
              <option value="all">All Origins</option>
              <option value="original">First-Party Original</option>
              <option value="derived-any">Any Derived / Joint / Bundle</option>
              <option value="joint-or-cross">Joint / Cross-Maker Only</option>
              <option value="quant-repack">Quant Repacks</option>
              <option value="unknown">Undisclosed / Verify</option>
            </select>
          </div>
        </div>

        <SmartSearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          ariaLabel="Search master catalog with fuzzy and exclusion operators"
          placeholder="Fuzzy search or reject: e.g. deepsek, qwen -closed, origin:derived, base:qwen3.8-27b…"
          quickChips={[
            { label: '-closed', token: '-closed', tone: 'exclude' },
            { label: '-origin:quant-repack', token: '-origin:quant-repack', tone: 'exclude' },
            { label: 'origin:derived', token: 'origin:derived', tone: 'include' },
            { label: 'qwen3.8-27b', token: 'qwen3.8-27b', tone: 'include' },
            { label: 'qwen OR deepseek', token: 'qwen OR deepseek', tone: 'include' },
          ]}
          syntaxExamples={[
            'qwen -closed',
            'deepsek (fuzzy)',
            'origin:derived',
            '-origin:quant-repack',
            'base:qwen3.8-27b',
            'ornith OR edge0',
          ]}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline text-[11px] text-ink-muted">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Showing <strong className="text-ink">{filteredRows.length}</strong> of {unifiedRows.length} unified
              rows{activeFilterCount > 0 ? ` · ${activeFilterCount} facet${activeFilterCount === 1 ? '' : 's'} active` : ''}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span>Sort:</span>
              <strong className="text-ink-secondary font-medium">
                {sortKey === 'default'
                  ? hasSearchQuery
                    ? 'Relevance'
                    : 'Params (desc)'
                  : `${SORT_LABELS[sortKey]} (${sortDir})`}
              </strong>
              {sortKey !== 'default' && (
                <button
                  type="button"
                  onClick={() => {
                    setSortKey('default');
                    setSortDir('desc');
                  }}
                  className="text-lapis hover:underline cursor-pointer"
                >
                  reset
                </button>
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs underline hover:text-ink cursor-pointer"
              >
                Reset filters
              </button>
            )}
            <button
              type="button"
              onClick={toggleAllSections}
              className="px-2.5 py-1 rounded-md border border-border-hairline bg-canvas text-xs text-ink hover:border-border-strong cursor-pointer"
            >
              {allCollapsed ? 'Expand all sections' : 'Collapse all sections'}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline text-[11px] text-ink-muted">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-ink-secondary">Quick glossary:</span>
            <span className="inline-flex items-center gap-1">Access <Hint termKey="openness" /></span>
            <span className="inline-flex items-center gap-1">Origin <Hint termKey="origin-derivation" /></span>
            <span className="inline-flex items-center gap-1">Active / Total <Hint termKey="active-params" /></span>
            <span className="inline-flex items-center gap-1">$/1M Blend <Hint termKey="blended-price" /></span>
            <span className="inline-flex items-center gap-1">W / Ctx / $ Provenance <Hint termKey="provenance" /></span>
          </div>
          <span className="text-[11px] text-ink-muted">Click any column header to sort</span>
        </div>
      </div>

      {/* Collapsible access sections */}
      {filteredRows.length === 0 ? (
        <div className="bg-surface border border-border-hairline rounded-xl p-10 text-center space-y-2">
          <div className="font-serif text-lg text-ink">No unified rows match these facets</div>
          <p className="text-xs text-ink-muted">
            Try switching Access back to All, clearing family/weight/modality filters, or restoring the curated
            baseline.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-2 px-3.5 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleSections.map((access) => {
            const rows = groupedRows[access];
            if (rows.length === 0 && accessFilter !== 'all') return null;
            const collapsed = Boolean(collapsedSections[access]);
            return (
              <section
                key={access}
                className="bg-surface border border-border-hairline rounded-xl overflow-hidden"
                aria-label={`${ACCESS_LABELS[access]} section`}
              >
                <button
                  type="button"
                  onClick={() => toggleSection(access)}
                  aria-expanded={!collapsed}
                  className="w-full flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 bg-canvas/70 hover:bg-canvas transition-colors cursor-pointer text-left"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {collapsed ? (
                      <ChevronRight className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                    )}
                    <AccessBadge access={access} />
                    <span className="font-mono text-xs text-ink-muted tabular-nums">
                      {rows.length} row{rows.length === 1 ? '' : 's'}
                    </span>
                  </span>
                  <span className="text-[11px] text-ink-muted hidden sm:block">{ACCESS_DESCRIPTIONS[access]}</span>
                </button>

                {!collapsed && (
                  rows.length === 0 ? (
                    <div className="px-5 py-4 text-xs text-ink-muted">No rows in this section for the current facets.</div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse min-w-[1040px]">
                        <thead>
                          <tr className="border-y border-border-hairline bg-canvas/50 text-[11px] font-semibold text-ink-muted select-none">
                            <th
                              className="py-2.5 px-5 cursor-pointer hover:text-ink whitespace-nowrap"
                              aria-sort={sortKey === 'name' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                              onClick={() => toggleSort('name')}
                            >
                              Model{renderSortIcon('name')}
                            </th>
                            <th
                              className="py-2.5 px-3 cursor-pointer hover:text-ink whitespace-nowrap"
                              aria-sort={sortKey === 'family' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                              onClick={() => toggleSort('family')}
                            >
                              Family{renderSortIcon('family')}
                            </th>
                            <th
                              className="py-2.5 px-3 cursor-pointer hover:text-ink whitespace-nowrap"
                              aria-sort={sortKey === 'class' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                              onClick={() => toggleSort('class')}
                            >
                              Class / Modality{renderSortIcon('class')}
                            </th>
                            <th
                              className="py-2.5 px-3 text-right cursor-pointer hover:text-ink whitespace-nowrap"
                              aria-sort={sortKey === 'params' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                              onClick={() => toggleSort('params')}
                            >
                              Params{renderSortIcon('params')}
                            </th>
                            <th
                              className="py-2.5 px-3 text-right cursor-pointer hover:text-ink whitespace-nowrap"
                              aria-sort={sortKey === 'context' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                              onClick={() => toggleSort('context')}
                            >
                              Context{renderSortIcon('context')}
                            </th>
                            <th
                              className="py-2.5 px-3 text-right cursor-pointer hover:text-ink whitespace-nowrap"
                              aria-sort={sortKey === 'price' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                              onClick={() => toggleSort('price')}
                            >
                              $/1M Blend{renderSortIcon('price')}
                            </th>
                            <th
                              className="py-2.5 px-3 cursor-pointer hover:text-ink whitespace-nowrap"
                              aria-sort={sortKey === 'source' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                              onClick={() => toggleSort('source')}
                            >
                              Source{renderSortIcon('source')}
                            </th>
                            <th className="py-2.5 px-5">Provenance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-hairline text-xs">
                          {rows.map((row) => {
                            const expanded = expandedKey === row.key;
                            const curated = row.curatedId ? curatorById.get(row.curatedId) : undefined;
                            const weightClassLabel =
                              WEIGHT_CLASSES.find((w) => w.id === row.weightClass)?.label ??
                              'Undisclosed / API-only';
                            const sourceLabel =
                              row.originType === 'curated+live'
                                ? 'Curated + Live'
                                : row.originType === 'curated'
                                ? 'Curated'
                                : row.originType === 'openrouter'
                                ? 'OpenRouter live'
                                : 'Hugging Face live';
                            return (
                              <React.Fragment key={row.key}>
                                <tr
                                  onClick={() => setExpandedKey(expanded ? null : row.key)}
                                  className="hover:bg-canvas/80 transition-colors cursor-pointer align-top"
                                >
                                  <td className="py-3 px-5 max-w-[300px]">
                                    <div className="flex items-center gap-1.5">
                                      {expanded ? (
                                        <ChevronDown className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                                      )}
                                      <span className="font-semibold text-ink truncate" title={row.displayName}>
                                        {row.displayName}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                      <OriginBadge derivation={row.derivation} />
                                      {row.derivation.multiModelBundle && (
                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium leading-none whitespace-nowrap bg-warn-bg text-warn-ink-strong border-warn-border">
                                          Multi-model card
                                        </span>
                                      )}
                                    </div>
                                    {formatDerivationLine(row.derivation) && (
                                      <div className="text-[10.5px] text-ink-secondary mt-1 leading-snug">
                                        {formatDerivationLine(row.derivation)}
                                      </div>
                                    )}
                                    <div className="text-[11px] text-ink-muted mt-0.5 truncate">
                                      {row.provider ?? 'Provider n/a'}
                                      {row.licenseNote ? ` · ${row.licenseNote}` : ''}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 text-ink-secondary whitespace-nowrap">
                                    {(() => {
                                      const famLineage = resolveLineageForFamily(row.family);
                                      const famTarget: AtlasLinkTarget = famLineage
                                        ? { tab: 'qwen', lineage: famLineage }
                                        : { tab: 'top', family: row.family };
                                      return (
                                        <a
                                          href={buildAtlasHref(famTarget)}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (onNavigate && isPlainLeftClick(e)) {
                                              e.preventDefault();
                                              onNavigate(famTarget);
                                            }
                                          }}
                                          title={famLineage ? `Open ${row.family} lineage timeline` : `Open ${row.family} in Top Lists`}
                                          className="hover:text-lapis hover:underline underline-offset-2"
                                        >
                                          {row.family}
                                        </a>
                                      );
                                    })()}
                                  </td>
                                  <td className="py-3 px-3 text-ink-secondary whitespace-nowrap">
                                    <div>{weightClassLabel}</div>
                                    <div className="text-[10.5px] text-ink-muted">
                                      {MODALITY_LABELS[row.modality]} · {row.isMoE ? 'MoE' : 'Dense / undisclosed'}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                                    {row.totalB !== null && row.totalB > 0 ? (
                                      <>
                                        {formatParams(row.totalB)}
                                        {row.activeB !== null && row.activeB > 0 && row.isMoE && (
                                          <span className="block text-[10px] text-ink-muted">
                                            A {formatParams(row.activeB)}
                                          </span>
                                        )}
                                      </>
                                    ) : (
                                      <span className="text-ink-muted">Undisclosed</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                                    {formatContext(row.contextLength)}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                                    {formatPrice(row.blendedPricePerM)}
                                  </td>
                                  <td className="py-3 px-3 text-[11px] text-ink-secondary whitespace-nowrap">
                                    {sourceLabel}
                                  </td>
                                  <td className="py-3 px-5">
                                    <div className="flex flex-wrap items-center gap-1">
                                      <ProvenanceBadge kind={row.provenance.weights} label="W" />
                                      <ProvenanceBadge kind={row.provenance.context} label="Ctx" />
                                      <ProvenanceBadge kind={row.provenance.pricing} label="$" />
                                    </div>
                                  </td>
                                </tr>
                                {expanded && (
                                  <tr className="bg-canvas/60">
                                    <td colSpan={8} className="px-5 py-4 space-y-3 text-xs border-t border-border-hairline/70">
                                      {curated ? (
                                        <p className="text-ink-secondary leading-relaxed max-w-4xl">
                                          {curated.summary}
                                        </p>
                                      ) : (
                                        <p className="text-ink-secondary leading-relaxed max-w-4xl">
                                          Live-only row merged from the catalog snapshot. Parameter counts and
                                          access are inferred from available metadata; promote from Top Lists to add
                                          curated editorial detail.
                                        </p>
                                      )}

                                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                        <div className="bg-surface border border-border-hairline rounded-lg p-3">
                                          <div className="text-[10px] uppercase tracking-wide text-ink-muted mb-1">
                                            Access
                                          </div>
                                          <AccessBadge access={row.access} />
                                          <div className="text-[11px] text-ink-secondary mt-1.5">
                                            {ACCESS_DESCRIPTIONS[row.access]}
                                          </div>
                                        </div>
                                        <div className="bg-surface border border-border-hairline rounded-lg p-3">
                                          <div className="text-[10px] uppercase tracking-wide text-ink-muted mb-1">
                                            Provider / License
                                          </div>
                                          <div className="text-ink font-medium">{row.provider ?? 'Unknown'}</div>
                                          <div className="text-[11px] text-ink-secondary mt-0.5">
                                            {row.licenseNote ?? 'License not recorded'}
                                          </div>
                                        </div>
                                        <div className="bg-surface border border-border-hairline rounded-lg p-3">
                                          <div className="text-[10px] uppercase tracking-wide text-ink-muted mb-1">
                                            Hosting
                                          </div>
                                          <div className="text-ink">{row.hosting ?? 'Not recorded'}</div>
                                          <div className="text-[11px] text-ink-secondary mt-0.5">
                                            {MODALITY_LABELS[row.modality]} ·{' '}
                                            {row.formats.length > 0 ? row.formats.slice(0, 3).join(', ') : 'no weight formats'}
                                          </div>
                                        </div>
                                        <div className="bg-surface border border-border-hairline rounded-lg p-3">
                                          <div className="text-[10px] uppercase tracking-wide text-ink-muted mb-1">
                                            Provenance
                                          </div>
                                          <div className="flex flex-wrap items-center gap-1">
                                            <ProvenanceBadge kind={row.provenance.weights} label="Weights" />
                                            <ProvenanceBadge kind={row.provenance.context} label="Context" />
                                            <ProvenanceBadge kind={row.provenance.pricing} label="Pricing" />
                                          </div>
                                          {row.provenance.note && (
                                            <div className="text-[11px] text-ink-secondary mt-1.5 leading-relaxed">
                                              {row.provenance.note}
                                            </div>
                                          )}
                                        </div>
                                        <div className="bg-surface border border-border-hairline rounded-lg p-3 sm:col-span-2 lg:col-span-4">
                                          <div className="text-[10px] uppercase tracking-wide text-ink-muted mb-1">
                                            Origin &amp; Lineage (Derivative Check)
                                          </div>
                                          <div className="flex flex-wrap items-center gap-2">
                                            <OriginBadge derivation={row.derivation} />
                                            <span className="font-medium text-ink">{ORIGIN_LABELS[row.derivation.kind]}</span>
                                            {row.derivation.baseModel && (
                                              <span className="text-[11px] text-ink-secondary">
                                                Base:{' '}
                                                {(() => {
                                                  const baseToken = extractBaseQueryToken(row.derivation.baseModel);
                                                  if (!baseToken) {
                                                    return <strong className="text-ink font-medium">{row.derivation.baseModel}</strong>;
                                                  }
                                                  const baseTarget: AtlasLinkTarget = { tab: 'catalog', q: baseToken };
                                                  return (
                                                    <a
                                                      href={buildAtlasHref(baseTarget)}
                                                      onClick={(e) => {
                                                        e.stopPropagation();
                                                        if (isPlainLeftClick(e)) {
                                                          e.preventDefault();
                                                          setSearchQuery(baseToken);
                                                          setOriginFilter('all');
                                                          setFamilyFilter('all');
                                                          if (onNavigate) onNavigate(baseTarget);
                                                        }
                                                      }}
                                                      title={`Find all models referencing ${baseToken}`}
                                                      className="font-medium text-lapis hover:underline underline-offset-2"
                                                    >
                                                      {row.derivation.baseModel}
                                                    </a>
                                                  );
                                                })()}
                                                {row.derivation.baseMaker ? ` (${row.derivation.baseMaker})` : ''}
                                              </span>
                                            )}
                                            {row.derivation.inferred && (
                                              <span className="text-[10.5px] text-ink-muted">
                                                (inferred from catalog metadata — verify model card)
                                              </span>
                                            )}
                                          </div>
                                          {row.derivation.note && (
                                            <div className="text-[11px] text-ink-secondary mt-1.5 leading-relaxed">
                                              {row.derivation.note}
                                            </div>
                                          )}
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2">
                                        {row.curatedId && (
                                          <>
                                            <a
                                              href={buildAtlasHref({ tab: 'compare', a: row.curatedId })}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                if (isPlainLeftClick(e)) {
                                                  e.preventDefault();
                                                  onCompareModel(row.curatedId!);
                                                }
                                              }}
                                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-ink text-ink-contrast text-xs font-medium hover:bg-ink-hover transition-colors"
                                            >
                                              Compare w/ Peer
                                              <ArrowRight className="w-3 h-3" aria-hidden="true" />
                                            </a>
                                            <a
                                              href={buildAtlasHref({ tab: 'map', model: row.curatedId })}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                if (onNavigate && isPlainLeftClick(e)) {
                                                  e.preventDefault();
                                                  onNavigate({ tab: 'map', model: row.curatedId! });
                                                }
                                              }}
                                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong"
                                            >
                                              Architecture Map
                                            </a>
                                          </>
                                        )}
                                        <a
                                          href={buildAtlasHref({ tab: 'top', family: row.family, q: row.displayName })}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (onNavigate && isPlainLeftClick(e)) {
                                              e.preventDefault();
                                              onNavigate({ tab: 'top', family: row.family });
                                            }
                                          }}
                                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong"
                                        >
                                          Top Lists ({row.family})
                                        </a>
                                        {resolveLineageForFamily(row.family) && (
                                          <a
                                            href={buildAtlasHref({
                                              tab: 'qwen',
                                              lineage: resolveLineageForFamily(row.family)!,
                                            })}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              const lin = resolveLineageForFamily(row.family)!;
                                              if (onNavigate && isPlainLeftClick(e)) {
                                                e.preventDefault();
                                                onNavigate({ tab: 'qwen', lineage: lin });
                                              }
                                            }}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong"
                                          >
                                            Family Lineage
                                          </a>
                                        )}
                                        {extractBaseQueryToken(row.derivation.baseModel) && (
                                          <a
                                            href={buildAtlasHref({
                                              tab: 'catalog',
                                              q: extractBaseQueryToken(row.derivation.baseModel)!,
                                            })}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              const baseTok = extractBaseQueryToken(row.derivation.baseModel)!;
                                              if (isPlainLeftClick(e)) {
                                                e.preventDefault();
                                                setSearchQuery(baseTok);
                                                setOriginFilter('all');
                                                setFamilyFilter('all');
                                                if (onNavigate) onNavigate({ tab: 'catalog', q: baseTok });
                                              }
                                            }}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-lapis-soft border border-lapis/25 text-xs font-medium text-lapis hover:border-lapis/60"
                                          >
                                            Same Base / Derivatives
                                          </a>
                                        )}
                                        {row.formats.length > 0 && (
                                          <a
                                            href={buildAtlasHref({ tab: 'engines', q: row.formats[0] })}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              if (onNavigate && isPlainLeftClick(e)) {
                                                e.preventDefault();
                                                onNavigate({ tab: 'engines', q: row.formats[0] });
                                              }
                                            }}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong"
                                          >
                                            Engines ({row.formats[0]})
                                          </a>
                                        )}
                                        {safeExternalHref(row.huggingfaceUrl) && (
                                          <a
                                            href={safeExternalHref(row.huggingfaceUrl)!}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong"
                                          >
                                            Hugging Face
                                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                          </a>
                                        )}
                                        {safeExternalHref(row.openrouterUrl) && (
                                          <a
                                            href={safeExternalHref(row.openrouterUrl)!}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong"
                                          >
                                            OpenRouter
                                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                          </a>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                )}
              </section>
            );
          })}
        </div>
      )}

      <div className="text-[11px] text-ink-muted leading-relaxed">
        Provenance markers: <ProvenanceBadge kind="curated" /> curated baseline,{' '}
        <ProvenanceBadge kind="live" /> fetched from the weekly/local catalog snapshot,{' '}
        <ProvenanceBadge kind="disclosed" /> published by the vendor,{' '}
        <ProvenanceBadge kind="estimate" /> inferred or approximate,{' '}
        <ProvenanceBadge kind="unknown" /> not publicly disclosed,{' '}
        <ProvenanceBadge kind="n/a" /> not applicable (e.g. no public pricing for self-hosted weights). See{' '}
        <code className="font-mono">docs/VERACITY.md</code> for the spot-check process. Origin badges marked{' '}
        <span className="font-mono">*</span> are inferred heuristically from live repo/model IDs rather than curated
        verification; check the upstream model card for authoritative lineage.
      </div>
    </div>
  );
};
