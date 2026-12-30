import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Search } from 'lucide-react';
import veracityMeta from '../../data/veracity.json';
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

type AccessFacet = 'all' | ModelAccess;
type WeightFacet = 'all' | WeightClassId | 'undisclosed';
type SourceFacet = 'all' | 'curated' | 'live';
type OriginFacet = 'all' | 'original' | 'derived-any' | 'joint-or-cross' | 'quant-repack' | 'unknown';

interface MasterCatalogViewProps {
  curatedModels: CuratedModel[];
  liveData: LiveCatalogPayload | null;
  isLoadingLive: boolean;
  onOpenCuratedManager: () => void;
  onCompareModel: (curatedId: string) => void;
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
      className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium leading-none whitespace-nowrap ${tone}`}
    >
      {ACCESS_LABELS[access]}
    </span>
  );
}

function OriginBadge({ derivation }: { derivation: ModelDerivation }) {
  const kind: ModelOriginKind = derivation.kind;
  return (
    <span
      title={`${ORIGIN_LABELS[kind]}${derivation.inferred ? ' (inferred from ID)' : ''}: ${derivation.note ?? ORIGIN_DESCRIPTIONS[kind]}`}
      className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium leading-none whitespace-nowrap ${ORIGIN_BADGE_STYLES[kind]}`}
    >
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
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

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

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedRows.filter((row) => {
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
      if (q) {
        const hay = [
          row.displayName,
          row.family,
          row.provider ?? '',
          row.hosting ?? '',
          row.licenseNote ?? '',
          row.formats.join(' '),
          ACCESS_LABELS[row.access],
          ORIGIN_LABELS[row.derivation.kind],
          row.derivation.baseModel ?? '',
          row.derivation.baseMaker ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedRows, accessFilter, familyFilter, weightFilter, modalityFilter, sourceFilter, originFilter, searchQuery]);

  const groupedRows = useMemo(() => {
    const groups: Record<ModelAccess, UnifiedModelRow[]> = {
      'local-open': [],
      'api-open': [],
      'closed-api': [],
    };
    for (const row of filteredRows) groups[row.access].push(row);
    for (const key of ACCESS_ORDER) {
      groups[key].sort((a, b) => {
        const at = a.totalB ?? -1;
        const bt = b.totalB ?? -1;
        if (bt !== at) return bt - at;
        return a.displayName.localeCompare(b.displayName);
      });
    }
    return groups;
  }, [filteredRows]);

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

  return (
    <div className="space-y-6">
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
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search model, family, hosting…"
                className="bg-canvas border border-border-hairline rounded-lg pl-8 pr-3 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-lapis focus:outline-none w-52 sm:w-64"
              />
            </div>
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline text-[11px] text-ink-muted">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Showing <strong className="text-ink">{filteredRows.length}</strong> of {unifiedRows.length} unified
              rows{activeFilterCount > 0 ? ` · ${activeFilterCount} facet${activeFilterCount === 1 ? '' : 's'} active` : ''}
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
                          <tr className="border-y border-border-hairline bg-canvas/50 text-[11px] font-semibold text-ink-muted">
                            <th className="py-2.5 px-5">Model</th>
                            <th className="py-2.5 px-3">Family</th>
                            <th className="py-2.5 px-3">Class / Modality</th>
                            <th className="py-2.5 px-3 text-right">Params</th>
                            <th className="py-2.5 px-3 text-right">Context</th>
                            <th className="py-2.5 px-3 text-right">$/1M Blend</th>
                            <th className="py-2.5 px-3">Source</th>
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
                                  <td className="py-3 px-3 text-ink-secondary whitespace-nowrap">{row.family}</td>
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
                                                Base: <strong className="text-ink font-medium">{row.derivation.baseModel}</strong>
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
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              onCompareModel(row.curatedId!);
                                            }}
                                            className="px-3 py-1.5 rounded-lg bg-ink text-ink-contrast text-xs font-medium hover:bg-ink-hover transition-colors cursor-pointer"
                                          >
                                            Inspect / compare curated entry
                                          </button>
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
