import React, { useMemo, useState } from 'react';
import { Download, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { FAMILIES, TECHNIQUES, WEIGHT_CLASSES } from '../data/moeAtlas';
import type {
  ArchitectureType,
  CuratedModel,
  FamilyKey,
  KvTier,
  ModelAccess,
  ModelOpenness,
  TechniqueId,
  WeightClassId,
} from '../types/atlas';
import { ACCESS_LABELS, getModelAccess } from '../utils/access';
import { getModelDerivation, ORIGIN_LABELS } from '../utils/derivation';
import { matchFuzzyQuery, parseSearchQuery } from '../utils/fuzzySearch';
import { SmartSearchBar } from './SmartSearchBar';

export const OPENNESS_LABELS: Record<ModelOpenness, string> = {
  'open-weight': 'Open Weight',
  'open-source': 'Open Source',
  'closed-api': 'Closed / API',
};

export const ARCH_TYPE_LABELS: Record<ArchitectureType, string> = {
  moe: 'MoE',
  dense: 'Dense',
  'hybrid-ssm': 'Hybrid SSM',
  looped: 'Looped',
  multimodal: 'Multimodal',
  other: 'Other',
};

export function getModelOpenness(m: CuratedModel): ModelOpenness {
  return m.openness ?? 'open-weight';
}

export function getModelArchType(m: CuratedModel): ArchitectureType {
  if (m.architectureType) return m.architectureType;
  return m.looped ? 'looped' : 'moe';
}

interface CuratedListDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  curatedModels: CuratedModel[];
  isModified: boolean;
  onAddModel: (model: CuratedModel) => void;
  onDeleteModel: (id: string) => void;
  onClearAll: () => void;
  onRestoreDefaults: () => void;
  onExportWorkspace?: () => void;
  onImportWorkspace?: (file: File) => void;
}

const DEFAULT_TECH: Record<TechniqueId, 0 | 1 | 2> = {
  hybridLinear: 0,
  sparseAttn: 0,
  engram: 0,
  latentMoe: 0,
  looped: 0,
  residual: 0,
  drafter: 0,
  muonFp4: 0,
};

function inferWeightClass(totalB: number): WeightClassId {
  if (totalB <= 60) return 'compact';
  if (totalB <= 190) return 'mid-flash';
  if (totalB <= 560) return 'heavy-engram';
  return 'frontier';
}

export const CuratedListDrawer: React.FC<CuratedListDrawerProps> = ({
  isOpen,
  onClose,
  curatedModels,
  isModified,
  onAddModel,
  onDeleteModel,
  onClearAll,
  onRestoreDefaults,
  onExportWorkspace,
  onImportWorkspace,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [opennessFilter, setOpennessFilter] = useState<'all' | ModelOpenness>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Add model form fields
  const [name, setName] = useState('');
  const [org, setOrg] = useState('');
  const [family, setFamily] = useState<FamilyKey>('qwen');
  const [openness, setOpenness] = useState<ModelOpenness>('open-weight');
  const [access, setAccess] = useState<ModelAccess>('local-open');
  const [archType, setArchType] = useState<ArchitectureType>('moe');
  const [weightClass, setWeightClass] = useState<WeightClassId>('compact');
  const [totalB, setTotalB] = useState<number>(32);
  const [activeB, setActiveB] = useState<number>(32);
  const [engramB, setEngramB] = useState<number>(0);
  const [kvTier, setKvTier] = useState<KvTier>('standard');
  const [nativeFormat, setNativeFormat] = useState('GGUF');
  const [hasDrafter, setHasDrafter] = useState(false);
  const [summary, setSummary] = useState('');
  const [tech, setTech] = useState<Record<TechniqueId, 0 | 1 | 2>>(DEFAULT_TECH);

  const parsedQuery = useMemo(() => parseSearchQuery(searchQuery), [searchQuery]);
  const hasSearchQuery = parsedQuery.includes.length > 0 || parsedQuery.excludes.length > 0;

  const filteredModels = useMemo(() => {
    const scored: Array<{ m: CuratedModel; score: number }> = [];
    for (const m of curatedModels) {
      if (opennessFilter !== 'all' && getModelOpenness(m) !== opennessFilter) continue;
      let score = 0;
      if (hasSearchQuery) {
        const deriv = getModelDerivation(m);
        const res = matchFuzzyQuery(parsedQuery, {
          primary: `${m.name} ${m.shortName}`,
          text: `${m.org} ${m.familyLabel} ${getModelArchType(m)} ${getModelOpenness(m)} ${ACCESS_LABELS[getModelAccess(m)]} ${ORIGIN_LABELS[deriv.kind]} ${deriv.baseModel ?? ''} ${deriv.baseMaker ?? ''} ${m.tags.join(' ')}`,
          fields: {
            org: m.org,
            maker: m.org,
            family: m.familyLabel,
            origin: `${deriv.kind} ${ORIGIN_LABELS[deriv.kind]}`,
            base: `${deriv.baseModel ?? ''} ${deriv.baseMaker ?? ''}`,
            type: getModelArchType(m),
            access: `${getModelAccess(m)} ${ACCESS_LABELS[getModelAccess(m)]}`,
            license: getModelOpenness(m),
          },
        });
        if (!res.matched) continue;
        score = res.score;
      }
      scored.push({ m, score });
    }
    if (hasSearchQuery) scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.m);
  }, [curatedModels, hasSearchQuery, parsedQuery, opennessFilter]);

  if (!isOpen) return null;

  const cycleTech = (id: TechniqueId) => {
    setTech((prev) => ({
      ...prev,
      [id]: (((prev[id] + 1) % 3) as 0 | 1 | 2),
    }));
  };

  const resetForm = () => {
    setName('');
    setOrg('');
    setFamily('qwen');
    setOpenness('open-weight');
    setAccess('local-open');
    setArchType('moe');
    setWeightClass('compact');
    setTotalB(32);
    setActiveB(32);
    setEngramB(0);
    setKvTier('standard');
    setNativeFormat('GGUF');
    setHasDrafter(false);
    setSummary('');
    setTech(DEFAULT_TECH);
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Enter a model name.');
      return;
    }

    const isClosed = access === 'closed-api';
    const effectiveOpenness: ModelOpenness = isClosed
      ? 'closed-api'
      : openness === 'closed-api'
      ? 'open-weight'
      : openness;
    const safeTotal = isClosed ? 0 : Math.max(0.5, Number(totalB) || 1);
    const safeEngram = isClosed ? 0 : Math.max(0, Math.min(safeTotal, Number(engramB) || 0));
    const safeBackbone = isClosed ? 0 : Math.max(0.5, Number((safeTotal - safeEngram).toFixed(1)));
    const safeActive = isClosed
      ? 0
      : archType === 'dense'
      ? safeBackbone
      : Math.max(0.2, Math.min(safeTotal, Number(activeB) || safeBackbone));
    const sparsityPct =
      !isClosed && safeTotal > 0 ? Math.max(0, Math.round((1 - safeActive / safeTotal) * 100)) : 0;

    const shortName = cleanName.length > 20 ? `${cleanName.slice(0, 19)}…` : cleanName;
    const isLooped = archType === 'looped' || tech.looped > 0;
    const tags: string[] = [];
    if (isClosed) tags.push('closed');
    if (archType === 'dense') tags.push('dense');
    if (safeEngram > 0) tags.push('engram');
    if (isLooped) tags.push('looped');
    if (tech.hybridLinear > 0) tags.push('linear');
    if (!isClosed && safeBackbone <= 50) tags.push('local');

    const newModel: CuratedModel = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      shortName,
      org: org.trim() || 'Custom Lab',
      family,
      familyLabel: FAMILIES[family].name,
      weightClass: isClosed ? weightClass : inferWeightClass(safeTotal),
      totalB: safeTotal,
      backboneB: safeBackbone,
      activeB: safeActive,
      totalDisplay: isClosed
        ? 'Undisclosed'
        : safeTotal >= 1000
        ? `${(safeTotal / 1000).toFixed(1)}T`
        : `${safeTotal}B`,
      activeDisplay: isClosed ? 'Undisclosed' : `${safeActive}B`,
      sparsityPct,
      engramB: safeEngram,
      looped: isLooped,
      localFit: !isClosed && (archType === 'dense' ? safeBackbone <= 120 : safeTotal <= 750),
      kvTier,
      hasDrafter,
      matchKeywords: [cleanName.toLowerCase()],
      summary:
        summary.trim() ||
        `${ACCESS_LABELS[access]} (${OPENNESS_LABELS[effectiveOpenness]}) ${ARCH_TYPE_LABELS[archType]} entry added to your personal atlas.`,
      experts: {
        total: archType === 'dense' || isClosed ? 1 : 64,
        activeRouted: archType === 'dense' || isClosed ? 1 : 4,
        shared: 0,
        latent: tech.latentMoe > 0,
      },
      layerPatternTitle: isClosed ? 'Undisclosed architecture' : `${ARCH_TYPE_LABELS[archType]} stack`,
      layerBlocks: [
        {
          label: isClosed ? 'API-only / undisclosed' : `${ARCH_TYPE_LABELS[archType]} blocks`,
          color: FAMILIES[family].ink,
          count: 1,
          note: isClosed ? 'No published weights' : `${safeActive}B active / token`,
        },
      ],
      extras: {
        memory: safeEngram > 0 ? `${safeEngram}B host offload` : isClosed ? 'Undisclosed' : 'GPU / unified resident',
        kv: kvTier,
        drafter: hasDrafter ? 'Built-in drafter' : 'Standard decode',
        quantOpt: isClosed ? 'API only' : nativeFormat.trim() || 'GGUF',
      },
      tags,
      tech,
      techNotes: {},
      nativeFormat: isClosed ? 'API only' : nativeFormat.trim() || 'GGUF',
      openness: effectiveOpenness,
      access,
      modality: archType === 'multimodal' ? 'multimodal' : 'text',
      provenance: {
        weights: isClosed ? 'unknown' : 'curated',
        context: 'n/a',
        pricing: 'n/a',
        note: 'User-added curated entry; verify specs against upstream sources.',
      },
      architectureType: archType,
      isUserAdded: true,
    };

    onAddModel(newModel);
    resetForm();
    setShowAddForm(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Manage curated model list">
      <div className="fixed inset-0 bg-scrim backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-2xl bg-surface border-l border-border-hairline h-full overflow-y-auto p-6 space-y-5 shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-border-hairline">
          <div>
            <div className="text-xs text-ink-muted">
              Stored locally in this browser · {curatedModels.length} model{curatedModels.length === 1 ? '' : 's'}
            </div>
            <h2 className="font-serif text-2xl font-medium text-ink mt-0.5">
              Manage Curated Atlas List
            </h2>
            <p className="text-xs text-ink-secondary mt-1">
              Keep the default set, prune any entries, clear all to build your own list from scratch, or promote live models from Top Lists.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close curated list manager"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setShowAddForm((v) => !v);
              setFormError(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ink text-ink-contrast text-xs font-medium hover:bg-ink-hover transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {showAddForm ? 'Hide add form' : 'Add model'}
          </button>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {onExportWorkspace && (
              <button
                type="button"
                onClick={onExportWorkspace}
                className="inline-flex items-center gap-1 text-ink-secondary hover:text-ink cursor-pointer"
                title="Export curated list, presets, and custom hardware rigs as JSON"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export JSON
              </button>
            )}
            {onImportWorkspace && (
              <label
                className="inline-flex items-center gap-1 text-ink-secondary hover:text-ink cursor-pointer"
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
            {isModified && (
              <button
                type="button"
                onClick={() => {
                  onRestoreDefaults();
                  setConfirmClear(false);
                }}
                className="inline-flex items-center gap-1 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Restore defaults
              </button>
            )}
            {curatedModels.length > 0 && !confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 text-bad-ink hover:text-bad-ink cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Clear all
              </button>
            )}
            {confirmClear && (
              <span className="inline-flex items-center gap-2 bg-bad-bg border border-bad-border rounded-lg px-2.5 py-1">
                <span className="text-bad-ink font-medium">Clear all {curatedModels.length}?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="font-semibold text-bad-ink hover:underline cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
              </span>
            )}
          </div>
        </div>

        {/* Add Model Form */}
        {showAddForm && (
          <form onSubmit={handleSubmit} className="bg-canvas border border-border-hairline rounded-xl p-4 space-y-3.5">
            <div className="text-xs font-semibold text-ink">
              Add Open-Weight, Open-Source, Dense, MoE, or Closed API Model
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cm-name" className="block text-[11px] text-ink-muted mb-1">
                  Model Name
                </label>
                <input
                  id="cm-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Llama 4 Scout / Gemma 3 27B / Claude"
                  className="w-full bg-surface border border-border-hairline rounded-lg px-3 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="cm-org" className="block text-[11px] text-ink-muted mb-1">
                  Organization / Lab
                </label>
                <input
                  id="cm-org"
                  type="text"
                  value={org}
                  onChange={(e) => setOrg(e.target.value)}
                  placeholder="e.g., Meta, Google, Anthropic"
                  className="w-full bg-surface border border-border-hairline rounded-lg px-3 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label htmlFor="cm-access" className="block text-[11px] text-ink-muted mb-1">
                  Access Axis
                </label>
                <select
                  id="cm-access"
                  value={access}
                  onChange={(e) => {
                    const next = e.target.value as ModelAccess;
                    setAccess(next);
                    if (next === 'closed-api') {
                      setOpenness('closed-api');
                    } else if (openness === 'closed-api') {
                      setOpenness('open-weight');
                    }
                  }}
                  className="w-full bg-surface border border-border-hairline rounded-lg px-2 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                >
                  <option value="local-open">Local-open (self-hostable)</option>
                  <option value="api-open">API-open (open weights via API)</option>
                  <option value="closed-api">Closed API (proprietary cloud)</option>
                </select>
              </div>
              <div>
                <label htmlFor="cm-openness" className="block text-[11px] text-ink-muted mb-1">
                  Weights / Openness (legacy)
                </label>
                <select
                  id="cm-openness"
                  value={openness}
                  onChange={(e) => {
                    const next = e.target.value as ModelOpenness;
                    setOpenness(next);
                    if (next === 'closed-api') setAccess('closed-api');
                    else if (access === 'closed-api') setAccess('local-open');
                  }}
                  className="w-full bg-surface border border-border-hairline rounded-lg px-2 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                >
                  <option value="open-weight">Open Weight</option>
                  <option value="open-source">Open Source</option>
                  <option value="closed-api">Closed / API-Only</option>
                </select>
              </div>
              <div>
                <label htmlFor="cm-arch" className="block text-[11px] text-ink-muted mb-1">
                  Architecture
                </label>
                <select
                  id="cm-arch"
                  value={archType}
                  onChange={(e) => setArchType(e.target.value as ArchitectureType)}
                  className="w-full bg-surface border border-border-hairline rounded-lg px-2 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                >
                  <option value="moe">MoE / Sparse</option>
                  <option value="dense">Dense</option>
                  <option value="hybrid-ssm">Hybrid SSM / Linear</option>
                  <option value="looped">Looped Depth</option>
                  <option value="multimodal">Multimodal</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="cm-family" className="block text-[11px] text-ink-muted mb-1">
                  Plot Color Group
                </label>
                <select
                  id="cm-family"
                  value={family}
                  onChange={(e) => setFamily(e.target.value as FamilyKey)}
                  className="w-full bg-surface border border-border-hairline rounded-lg px-2 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                >
                  {(Object.keys(FAMILIES) as FamilyKey[]).map((k) => (
                    <option key={k} value={k}>
                      {FAMILIES[k].name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cm-format" className="block text-[11px] text-ink-muted mb-1">
                  Format
                </label>
                <input
                  id="cm-format"
                  type="text"
                  disabled={openness === 'closed-api'}
                  value={openness === 'closed-api' ? 'API only' : nativeFormat}
                  onChange={(e) => setNativeFormat(e.target.value)}
                  className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink disabled:opacity-50 focus:border-lapis focus:outline-none"
                />
              </div>
            </div>

            {openness !== 'closed-api' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="cm-total" className="block text-[11px] text-ink-muted mb-1">
                    Total Params (B)
                  </label>
                  <input
                    id="cm-total"
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={totalB}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setTotalB(val);
                      if (archType === 'dense') setActiveB(val);
                    }}
                    className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink tabular-nums focus:border-lapis focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="cm-active" className="block text-[11px] text-ink-muted mb-1">
                    Active Params (B)
                  </label>
                  <input
                    id="cm-active"
                    type="number"
                    min={0.2}
                    step={0.1}
                    disabled={archType === 'dense'}
                    value={archType === 'dense' ? totalB : activeB}
                    onChange={(e) => setActiveB(Number(e.target.value))}
                    className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink disabled:opacity-50 tabular-nums focus:border-lapis focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="cm-engram" className="block text-[11px] text-ink-muted mb-1">
                    Offload Table (B)
                  </label>
                  <input
                    id="cm-engram"
                    type="number"
                    min={0}
                    step={0.5}
                    value={engramB}
                    onChange={(e) => setEngramB(Number(e.target.value))}
                    className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink tabular-nums focus:border-lapis focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="cm-kv" className="block text-[11px] text-ink-muted mb-1">
                    KV Tier
                  </label>
                  <select
                    id="cm-kv"
                    value={kvTier}
                    onChange={(e) => setKvTier(e.target.value as KvTier)}
                    className="w-full bg-surface border border-border-hairline rounded-lg px-2 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                  >
                    <option value="standard">Standard GQA</option>
                    <option value="mla">MLA</option>
                    <option value="hybrid-linear">Hybrid Linear</option>
                    <option value="sparse-csa">Sparse CSA</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cm-wc" className="block text-[11px] text-ink-muted mb-1">
                    Approximate Tier
                  </label>
                  <select
                    id="cm-wc"
                    value={weightClass}
                    onChange={(e) => setWeightClass(e.target.value as WeightClassId)}
                    className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
                  >
                    {WEIGHT_CLASSES.map((wc) => (
                      <option key={wc.id} value={wc.id}>
                        {wc.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end text-[11px] text-ink-muted pb-1.5">
                  Closed API models skip VRAM/quant estimates where internals aren&apos;t published.
                </div>
              </div>
            )}

            <div>
              <label htmlFor="cm-summary" className="block text-[11px] text-ink-muted mb-1">
                Short Note (optional)
              </label>
              <input
                id="cm-summary"
                type="text"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Key architectural detail, release note, or why it's in your list"
                className="w-full bg-surface border border-border-hairline rounded-lg px-3 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] text-ink-muted">
                Matrix traits (click to cycle: — none · ◐ partial · ✓ full)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TECHNIQUES.map((t) => {
                  const val = tech[t.id];
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => cycleTech(t.id)}
                      className={`px-2 py-1 rounded-md border text-[11px] cursor-pointer transition-colors ${
                        val === 2
                          ? 'bg-lapis-soft border-lapis text-lapis font-semibold'
                          : val === 1
                          ? 'bg-surface-muted border-border-strong text-ink font-medium'
                          : 'bg-surface border-border-hairline text-ink-muted hover:text-ink'
                      }`}
                    >
                      {val === 2 ? '✓ ' : val === 1 ? '◐ ' : '— '}
                      {t.short}
                    </button>
                  );
                })}
              </div>
            </div>

            {openness !== 'closed-api' && (
              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hasDrafter}
                  onChange={(e) => setHasDrafter(e.target.checked)}
                  className="accent-lapis"
                />
                Has built-in speculative drafter (MTP / DFlash / DSpark)
              </label>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-warn-ink">{formError ?? ''}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setShowAddForm(false);
                  }}
                  className="px-3 py-1.5 text-xs text-ink-secondary hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-lapis text-white text-xs font-medium hover:bg-lapis-hover transition-colors cursor-pointer"
                >
                  Add to curated list
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-start gap-2.5">
          <SmartSearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            ariaLabel="Filter curated models with fuzzy and exclusion operators"
            placeholder="Fuzzy filter or reject: e.g. qwen -closed, deepsek…"
            className="flex-1 min-w-[220px]"
            syntaxExamples={['qwen -closed', 'deepsek (fuzzy)', 'type:dense', 'origin:derived']}
          />
          <select
            aria-label="Filter by openness"
            value={opennessFilter}
            onChange={(e) => setOpennessFilter(e.target.value as 'all' | ModelOpenness)}
            className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
          >
            <option value="all">All access types</option>
            <option value="open-weight">Open Weight</option>
            <option value="open-source">Open Source</option>
            <option value="closed-api">Closed / API-Only</option>
          </select>
        </div>

        {/* Curated List */}
        {curatedModels.length === 0 ? (
          <div className="bg-canvas border border-border-hairline rounded-xl p-6 text-center space-y-2">
            <div className="font-serif text-base text-ink">Your curated list is empty</div>
            <p className="text-xs text-ink-secondary">
              Add your own models above, promote any live model from Top Lists, or restore the default 2026 baseline.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border-hairline border border-border-hairline rounded-xl overflow-hidden">
            {filteredModels.map((m) => {
              const op = getModelOpenness(m);
              const ac = getModelAccess(m);
              const at = getModelArchType(m);
              return (
                <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-3 bg-surface hover:bg-canvas/70 transition-colors">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-ink truncate">{m.name}</span>
                      {m.isUserAdded && (
                        <span className="text-[10px] font-mono text-lapis">custom</span>
                      )}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span>{m.org}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ACCESS_LABELS[ac]} · {OPENNESS_LABELS[op]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ARCH_TYPE_LABELS[at]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {op === 'closed-api' || m.totalB <= 0
                          ? 'Undisclosed weights'
                          : `${m.totalDisplay} total / ${m.activeDisplay} active`}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteModel(m.id)}
                    aria-label={`Remove ${m.name} from curated list`}
                    className="p-1.5 rounded-lg text-ink-muted hover:text-bad-ink hover:bg-bad-bg transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
            {filteredModels.length === 0 && (
              <div className="px-4 py-5 text-xs text-ink-muted text-center bg-canvas">
                No curated models match your filter.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
