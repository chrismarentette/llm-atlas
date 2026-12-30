import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, Plus, RotateCcw, X } from 'lucide-react';
import {
  DIFF_PRESETS,
  FAMILIES,
  QUANT_PRESETS,
  WEIGHT_CLASSES,
} from '../data/moeAtlas';
import type { CuratedModel, DiffPreset, HardwareId, HardwareTarget, QuantId } from '../types/atlas';
import {
  computeArchitectureSimilarity,
  estimateQuantMemory,
  formatContext,
  getHardwareTarget,
  getQuantPreset,
} from '../utils/quantMath';
import { formatReviewedDate, getReviewFreshness } from '../utils/presetFreshness';
import { BADGE_TONES, getModelBadges, getModelOneLiner } from '../utils/plainLanguage';
import {
  formatDerivationLine,
  getModelDerivation,
  needsOriginCallout,
  ORIGIN_BADGE_STYLES,
  ORIGIN_LABELS,
  ORIGIN_SHORT_LABELS,
} from '../utils/derivation';
import {
  CollapseButton,
  GlossaryTrigger,
  Hint,
  MoreDetail,
  WhyCompared,
  useSectionOpen,
} from './ProgressiveDisclosure';
import { deriveModelFlowSpec, getFlowDifferences, ModelFlowDiagram } from './ModelFlowDiagram';
import { OriginIcon } from './AtlasIcons';
import {
  buildAtlasHref,
  extractBaseQueryToken,
  isPlainLeftClick,
  resolveLineageForFamily,
  type AtlasLinkTarget,
} from '../utils/atlasLinks';

interface CompareViewProps {
  curatedModels: CuratedModel[];
  onOpenCuratedManager: () => void;
  modelAId: string;
  modelBId: string;
  onChangeModelA: (id: string) => void;
  onChangeModelB: (id: string) => void;
  onNavigate?: (target: AtlasLinkTarget) => void;
  quantId: QuantId;
  onChangeQuant: (id: QuantId) => void;
  contextLength: number;
  hardwareId: HardwareId;
  engineId: string;
  enableSpeculative: boolean;
  customEngineMultipliers: Record<string, number>;
  customHwUtil: Record<string, number>;
  customHardwareProfiles: HardwareTarget[];
  presets: DiffPreset[];
  onAddPreset: (label: string, pair: [string, string], classTag?: string) => void;
  onDeletePreset: (id: string) => void;
  onResetPresets: () => void;
}

function ModelDiffColumn({
  model,
  quantId,
  contextLength,
  hardwareId,
  engineId,
  enableSpeculative,
  customEngineMultipliers,
  customHwUtil,
  customHardwareProfiles,
  onNavigate,
}: {
  model: CuratedModel;
  quantId: QuantId;
  contextLength: number;
  hardwareId: HardwareId;
  engineId: string;
  enableSpeculative: boolean;
  customEngineMultipliers: Record<string, number>;
  customHwUtil: Record<string, number>;
  customHardwareProfiles: HardwareTarget[];
  onNavigate?: (target: AtlasLinkTarget) => void;
}) {
  const fam = FAMILIES[model.family];
  const quant = getQuantPreset(quantId);
  const mem = estimateQuantMemory(
    model.backboneB,
    model.engramB,
    model.activeB,
    model.kvTier,
    quantId,
    contextLength,
    hardwareId,
    {
      engineId,
      hasDrafter: model.hasDrafter,
      drafterTypeText: model.extras.drafter,
      enableSpeculative,
      customEngineMultipliers,
      customHwUtil,
      customHardwareProfiles,
      modelNameHint: model.name,
    }
  );

  const plainBadges = getModelBadges(model);
  const activeExpertPct = Math.min(100, Math.max(4, (model.experts.activeRouted / model.experts.total) * 100));
  const totalBarDenom = Math.max(1, mem.totalSystemGb);
  const backbonePct = (mem.backboneVramGb / totalBarDenom) * 100;
  const kvPct = (mem.kvCacheGb / totalBarDenom) * 100;
  const ddrPct = (mem.engramRamGb / totalBarDenom) * 100;
  const weightClassMeta = WEIGHT_CLASSES.find((w) => w.id === model.weightClass);

  return (
    <article className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-border-hairline">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted mb-1">
            <span>{model.org}</span>
            <span aria-hidden="true">·</span>
            <span>{weightClassMeta?.label}</span>
          </div>
          <h3 className="font-serif text-xl sm:text-2xl font-medium text-ink leading-tight">
            {model.name}
          </h3>
          <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed mt-2">{model.summary}</p>
          <p className="text-[11px] text-ink mt-2 bg-lapis-soft/50 border border-lapis/15 rounded-md px-2.5 py-1.5 leading-relaxed">
            {getModelOneLiner(model)}
          </p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {plainBadges.map((badge) => (
              <span
                key={badge.label}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-medium ${BADGE_TONES[badge.tone]}`}
              >
                {badge.term ? <GlossaryTrigger termKey={badge.term}>{badge.label}</GlossaryTrigger> : badge.label}
              </span>
            ))}
          </div>
          {(() => {
            const deriv = getModelDerivation(model);
            if (!needsOriginCallout(deriv)) return null;
            return (
              <div className={`mt-2 rounded-md border px-2.5 py-1.5 text-[11px] leading-relaxed ${ORIGIN_BADGE_STYLES[deriv.kind]}`}>
                <strong className="font-semibold">{ORIGIN_LABELS[deriv.kind]}</strong>
                {deriv.baseModel ? ` · Base: ${deriv.baseModel}` : ''}
                {deriv.baseMaker ? ` (${deriv.baseMaker})` : ''}
                {deriv.note ? <div className="mt-0.5 opacity-90">{deriv.note}</div> : null}
              </div>
            );
          })()}
          <div className="flex flex-wrap items-center gap-1.5 mt-2.5 text-[10.5px]">
            <a
              href={buildAtlasHref({ tab: 'map', model: model.id })}
              onClick={(e) => {
                if (onNavigate && isPlainLeftClick(e)) {
                  e.preventDefault();
                  onNavigate({ tab: 'map', model: model.id });
                }
              }}
              className="px-2 py-0.5 rounded border border-border-hairline bg-canvas text-ink-secondary hover:text-lapis hover:border-lapis/40 transition-colors"
            >
              On Map
            </a>
            <a
              href={buildAtlasHref({ tab: 'catalog', q: model.name })}
              onClick={(e) => {
                if (onNavigate && isPlainLeftClick(e)) {
                  e.preventDefault();
                  onNavigate({ tab: 'catalog', q: model.name });
                }
              }}
              className="px-2 py-0.5 rounded border border-border-hairline bg-canvas text-ink-secondary hover:text-lapis hover:border-lapis/40 transition-colors"
            >
              Master View
            </a>
            {resolveLineageForFamily(model.familyLabel) && (
              <a
                href={buildAtlasHref({
                  tab: 'qwen',
                  lineage: resolveLineageForFamily(model.familyLabel)!,
                })}
                onClick={(e) => {
                  const lin = resolveLineageForFamily(model.familyLabel)!;
                  if (onNavigate && isPlainLeftClick(e)) {
                    e.preventDefault();
                    onNavigate({ tab: 'qwen', lineage: lin });
                  }
                }}
                className="px-2 py-0.5 rounded border border-border-hairline bg-canvas text-ink-secondary hover:text-lapis hover:border-lapis/40 transition-colors"
              >
                Lineage
              </a>
            )}
            {extractBaseQueryToken(getModelDerivation(model).baseModel) && (
              <a
                href={buildAtlasHref({
                  tab: 'catalog',
                  q: extractBaseQueryToken(getModelDerivation(model).baseModel)!,
                })}
                onClick={(e) => {
                  const tok = extractBaseQueryToken(getModelDerivation(model).baseModel)!;
                  if (onNavigate && isPlainLeftClick(e)) {
                    e.preventDefault();
                    onNavigate({ tab: 'catalog', q: tok });
                  }
                }}
                className="px-2 py-0.5 rounded border border-lapis/25 bg-lapis-soft text-lapis hover:border-lapis/60 transition-colors"
              >
                Same Base
              </a>
            )}
          </div>
        </div>
        <div className="text-right shrink-0 font-mono tabular-nums">
          <div className="text-base font-semibold" style={{ color: fam.ink }}>
            {model.activeB}B active
          </div>
          <div className="text-xs text-ink-muted mt-0.5">of {model.totalDisplay}</div>
          <div className="text-[11px] text-ink-secondary mt-1">{model.sparsityPct}% sparsity</div>
        </div>
      </div>

      {/* Repeating Layer Pattern Schematic */}
      <MoreDetail id={`compare-${model.id}-layers`} label="More detail: layer block pattern">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
          <span className="text-xs font-semibold text-ink">Layer Block Pattern</span>
          <span className="text-[11px] font-mono text-ink-muted">{model.layerPatternTitle}</span>
        </div>
        <div className="space-y-1.5 bg-canvas p-3 rounded-lg border border-border-hairline">
          {model.layerBlocks.flatMap((block) =>
            Array.from({ length: block.count }).map((_, idx) => (
              <div
                key={`${block.label}-${idx}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border text-xs"
                style={{
                  backgroundColor: `color-mix(in srgb, ${block.color} 8%, transparent)`,
                  borderColor: `color-mix(in srgb, ${block.color} 28%, transparent)`,
                }}
              >
                <span className="font-medium text-ink">{block.label}</span>
                <span className="font-mono text-[11px] text-ink-secondary shrink-0">{block.note}</span>
              </div>
            ))
          )}
        </div>
      </div>
      </MoreDetail>

      {/* MoE Expert Routing Bar */}
      <div>
        <div className="flex items-baseline justify-between gap-2 mb-2">
          <span className="text-xs font-semibold text-ink inline-flex items-center gap-1">MoE Expert Routing <Hint termKey="moe" /></span>
          <span className="text-[11px] text-ink-muted">
            {model.experts.latent ? 'LatentMoE projection' : 'Standard FFN experts'}
            {model.looped ? ' · Looped depth' : ''}
          </span>
        </div>
        <div className="bg-canvas p-3.5 rounded-lg border border-border-hairline space-y-2.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-ink">
              Routed: <strong style={{ color: fam.ink }}>{model.experts.activeRouted}</strong> /{' '}
              {model.experts.total} experts
            </span>
            <span className="text-ink-muted">
              {model.experts.shared > 0 ? `+ ${model.experts.shared} shared` : 'No shared expert'}
            </span>
          </div>
          <div className="w-full h-2.5 bg-border-hairline/70 rounded-full overflow-hidden flex">
            <div style={{ width: `${activeExpertPct}%`, backgroundColor: fam.ink }} className="h-full" />
            {model.experts.shared > 0 && (
              <div style={{ width: '4%' }} className="h-full bg-ink/80" title="Shared expert" />
            )}
          </div>
        </div>
      </div>

      {/* Stacked Memory Allocation Bar */}
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
          <span className="text-xs font-semibold text-ink inline-flex items-center gap-1">
            Memory Footprint ({quant.label} · {formatContext(contextLength)} ctx)
            <Hint termKey="quants" />
            <Hint termKey="kv-cache" />
          </span>
          <span className="text-xs font-mono font-medium text-ink tabular-nums">
            {mem.totalVramGb} GB VRAM{mem.engramRamGb > 0 ? ` + ${mem.engramRamGb} GB DDR` : ''}
          </span>
        </div>
        <div className="bg-canvas p-3.5 rounded-lg border border-border-hairline space-y-2.5">
          <div className="w-full h-3 bg-border-hairline/60 rounded-full overflow-hidden flex">
            <div
              style={{ width: `${backbonePct}%`, backgroundColor: fam.ink }}
              className="h-full"
              title={`Backbone VRAM: ${mem.backboneVramGb} GB`}
            />
            <div
              style={{ width: `${kvPct}%`, backgroundColor: 'var(--color-lapis)' }}
              className="h-full"
              title={`KV Cache: ${mem.kvCacheGb} GB`}
            />
            {mem.engramRamGb > 0 && (
              <div
                style={{ width: `${ddrPct}%`, backgroundColor: 'var(--color-ink-muted)' }}
                className="h-full"
                title={`Host DDR Offload: ${mem.engramRamGb} GB`}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-ink-secondary">
            <span>Backbone: {mem.backboneVramGb} GB</span>
            <span>KV: {mem.kvCacheGb} GB</span>
            <span>DDR Offload: {mem.engramRamGb} GB</span>
            <span className="text-ink font-medium">{mem.fit}</span>
          </div>
        </div>
      </div>

      {/* Subsystem Definition Grid */}
      <MoreDetail id={`compare-${model.id}-subsystems`} label="More detail: offload, KV, drafter & quant">
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
        <div>
          <dt className="text-ink-muted">Offload / Memory</dt>
          <dd className="text-ink font-medium mt-0.5">{model.extras.memory}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">KV Compression</dt>
          <dd className="text-ink font-medium mt-0.5">{model.extras.kv}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Speculative Drafter</dt>
          <dd className="text-ink font-medium mt-0.5">{model.extras.drafter}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Quant &amp; Optimizer</dt>
          <dd className="text-ink font-medium mt-0.5">{model.extras.quantOpt}</dd>
        </div>
        <div className="sm:col-span-2 pt-2 border-t border-border-hairline/70 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="text-ink-muted">Local tier: </span>
            <span className="text-ink font-medium">{mem.localUseCaseTier}</span>
          </div>
          <div className="text-[11px] text-ink-secondary">
            Engines:{' '}
            <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {mem.suggestedEngines.map((engName, idx) => {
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
                        }
                      }}
                      className="text-lapis hover:underline underline-offset-2"
                    >
                      {engName}
                    </a>
                  </React.Fragment>
                );
              })}
            </span>
          </div>
        </div>
      </dl>
      </MoreDetail>
    </article>
  );
}

function ClassTableBody({ wcId, children }: { wcId: string; children: React.ReactNode }) {
  const open = useSectionOpen(`compare-class-${wcId}`);
  if (!open) return null;
  return <>{children}</>;
}

function FlowComparisonBody({ children }: { children: React.ReactNode }) {
  const open = useSectionOpen('compare-flow');
  if (!open) return null;
  return <>{children}</>;
}

export const CompareView: React.FC<CompareViewProps> = ({
  curatedModels,
  onOpenCuratedManager,
  modelAId,
  modelBId,
  onChangeModelA,
  onChangeModelB,
  onNavigate,
  quantId,
  onChangeQuant,
  contextLength,
  hardwareId,
  engineId,
  enableSpeculative,
  customEngineMultipliers,
  customHwUtil,
  customHardwareProfiles,
  presets,
  onAddPreset,
  onDeletePreset,
  onResetPresets,
}) => {
  const [viewMode, setViewMode] = useState<'diff' | 'classes'>('diff');
  const [classSortKey, setClassSortKey] = useState<'default' | 'name' | 'total' | 'active' | 'offload' | 'vram' | 'tps' | 'fit'>('default');
  const [classSortDir, setClassSortDir] = useState<'asc' | 'desc'>('desc');
  const [isAddingPreset, setIsAddingPreset] = useState<boolean>(false);
  const [newPresetLabel, setNewPresetLabel] = useState<string>('');
  const [newPresetTag, setNewPresetTag] = useState<string>('');
  const [presetError, setPresetError] = useState<string | null>(null);
  const divergencesOpen = useSectionOpen('compare-divergences');

  const modelA = useMemo(
    () => curatedModels.find((m) => m.id === modelAId) ?? curatedModels[0] ?? null,
    [curatedModels, modelAId]
  );
  const modelB = useMemo(
    () => curatedModels.find((m) => m.id === modelBId) ?? curatedModels[1] ?? curatedModels[0] ?? null,
    [curatedModels, modelBId]
  );

  const memA = useMemo(
    () =>
      modelA
        ? estimateQuantMemory(modelA.backboneB, modelA.engramB, modelA.activeB, modelA.kvTier, quantId, contextLength, hardwareId, {
            engineId,
            hasDrafter: modelA.hasDrafter,
            drafterTypeText: modelA.extras.drafter,
            enableSpeculative,
            customEngineMultipliers,
            customHwUtil,
            customHardwareProfiles,
            modelNameHint: modelA.name,
          })
        : null,
    [modelA, quantId, contextLength, hardwareId, engineId, enableSpeculative, customEngineMultipliers, customHwUtil, customHardwareProfiles]
  );
  const memB = useMemo(
    () =>
      modelB
        ? estimateQuantMemory(modelB.backboneB, modelB.engramB, modelB.activeB, modelB.kvTier, quantId, contextLength, hardwareId, {
            engineId,
            hasDrafter: modelB.hasDrafter,
            drafterTypeText: modelB.extras.drafter,
            enableSpeculative,
            customEngineMultipliers,
            customHwUtil,
            customHardwareProfiles,
            modelNameHint: modelB.name,
          })
        : null,
    [modelB, quantId, contextLength, hardwareId, engineId, enableSpeculative, customEngineMultipliers, customHwUtil, customHardwareProfiles]
  );

  const similarityPct = useMemo(
    () => (modelA && modelB ? computeArchitectureSimilarity(modelA, modelB) : 0),
    [modelA, modelB]
  );
  const sameWeightClass = Boolean(modelA && modelB && modelA.weightClass === modelB.weightClass);
  const hw = getHardwareTarget(hardwareId, customHardwareProfiles);
  const quant = getQuantPreset(quantId);

  const activeDelta = modelA && modelB ? Number((modelA.activeB - modelB.activeB).toFixed(1)) : 0;
  const vramDelta = memA && memB ? Number((memA.totalVramGb - memB.totalVramGb).toFixed(1)) : 0;

  const presetsModified = useMemo(() => {
    if (presets.length !== DIFF_PRESETS.length) return true;
    return presets.some((p, i) => {
      const def = DIFF_PRESETS[i];
      return (
        p.id !== def.id ||
        p.label !== def.label ||
        p.pair[0] !== def.pair[0] ||
        p.pair[1] !== def.pair[1]
      );
    });
  }, [presets]);

  const stalePresets = useMemo(
    () => presets.filter((p) => getReviewFreshness(p).isStale),
    [presets]
  );
  const latestPresetReview = useMemo(() => {
    const dates = presets
      .map((p) => formatReviewedDate(p.reviewedAt))
      .filter((d): d is string => Boolean(d))
      .sort();
    return dates.length > 0 ? dates[dates.length - 1] : null;
  }, [presets]);

  if (!modelA || !modelB || !memA || !memB) {
    return (
      <div className="bg-surface border border-border-hairline rounded-xl p-10 text-center space-y-3">
        <h2 className="font-serif text-xl font-medium text-ink">No models to compare</h2>
        <p className="text-sm text-ink-secondary max-w-md mx-auto">
          Add models to your curated list, promote live entries from Top Lists, or restore defaults to compare architectures side by side.
        </p>
        <button
          type="button"
          onClick={onOpenCuratedManager}
          className="px-4 py-2 rounded-lg bg-ink text-ink-contrast text-xs font-medium hover:bg-ink-hover transition-colors cursor-pointer"
        >
          Manage curated list
        </button>
      </div>
    );
  }

  const applyPreset = (pair: [string, string]) => {
    onChangeModelA(pair[0]);
    onChangeModelB(pair[1]);
    setViewMode('diff');
  };

  const openAddPresetForm = () => {
    const classMeta = WEIGHT_CLASSES.find((w) => w.id === modelA.weightClass);
    setNewPresetLabel(`${modelA.shortName} vs ${modelB.shortName}`);
    setNewPresetTag(sameWeightClass && classMeta ? classMeta.label : '');
    setPresetError(null);
    setIsAddingPreset(true);
  };

  const submitAddPreset = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPresetLabel.trim();
    if (!trimmed) {
      setPresetError('Enter a name for this preset.');
      return;
    }
    if (modelA.id === modelB.id) {
      setPresetError('Choose two different architectures to save a preset.');
      return;
    }
    const alreadyExists = presets.some(
      (p) =>
        (p.pair[0] === modelA.id && p.pair[1] === modelB.id) ||
        (p.pair[0] === modelB.id && p.pair[1] === modelA.id)
    );
    if (alreadyExists) {
      setPresetError('This pair is already in your presets.');
      return;
    }
    onAddPreset(trimmed, [modelA.id, modelB.id], newPresetTag);
    setIsAddingPreset(false);
    setPresetError(null);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar: Mode Switch + Weight-Class Presets */}
      <div className="bg-surface border border-border-hairline rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-surface-muted rounded-lg" role="group" aria-label="Comparison view mode">
              <button
                type="button"
                onClick={() => setViewMode('diff')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  viewMode === 'diff' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                2-Way Diff
              </button>
              <button
                type="button"
                onClick={() => setViewMode('classes')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  viewMode === 'classes' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Weight-Class Groups
              </button>
            </div>
            <Hint termKey="weight-class" />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-2">
              <label htmlFor="compare-quant-select" className="text-ink-muted whitespace-nowrap inline-flex items-center gap-1">
                Quant basis:
                <Hint termKey="quants" />
              </label>
              <select
                id="compare-quant-select"
                value={quantId}
                onChange={(e) => onChangeQuant(e.target.value as QuantId)}
                className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 font-mono text-xs text-ink focus:border-lapis focus:outline-none"
              >
                {QUANT_PRESETS.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 pl-1 sm:pl-3 sm:border-l sm:border-border-hairline">
              {latestPresetReview && (
                <span className="text-[11px] text-ink-muted whitespace-nowrap">
                  Reviewed {latestPresetReview}
                </span>
              )}
              {presetsModified && (
                <button
                  type="button"
                  onClick={() => {
                    onResetPresets();
                    setPresetError(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Restore defaults
                </button>
              )}
              <button
                type="button"
                onClick={isAddingPreset ? () => setIsAddingPreset(false) : openAddPresetForm}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-muted/80 hover:bg-surface-muted text-xs font-medium text-ink transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Save current pair
              </button>
            </div>
          </div>
        </div>

        {/* Editable Weight-Class-Accurate Presets (saved in browser) */}
        <div className="pt-3 border-t border-border-hairline space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-ink-muted mr-1 inline-flex items-center gap-1">Matched peer presets: <Hint termKey="moe" /></span>
              {presets.length === 0 ? (
                <span className="text-xs text-ink-muted italic">
                  No saved presets yet — save the current pair below or restore defaults.
                </span>
              ) : (
                presets.map((preset) => {
                  const isCurrent =
                    viewMode === 'diff' &&
                    ((modelAId === preset.pair[0] && modelBId === preset.pair[1]) ||
                      (modelAId === preset.pair[1] && modelBId === preset.pair[0]));
                  const freshness = getReviewFreshness(preset);
                  const reviewedLabel = formatReviewedDate(preset.reviewedAt);
                  const presetTitleParts = [
                    preset.classTag ? `${preset.label} (${preset.classTag})` : preset.label,
                    reviewedLabel ? `Reviewed ${reviewedLabel} · ${freshness.cadenceDays}d cadence` : null,
                    freshness.isStale
                      ? `Stale: ${freshness.daysSinceReview}d since review (${freshness.staleByDays}d overdue)`
                      : null,
                  ].filter(Boolean);
                  return (
                    <div
                      key={preset.id}
                      className={`inline-flex items-center rounded-lg border transition-colors ${
                        isCurrent
                          ? 'bg-lapis text-white border-lapis'
                          : freshness.isStale
                          ? 'bg-warn-bg text-warn-ink border-warn-border hover:border-warn-ink'
                          : 'bg-canvas text-ink border-border-hairline hover:border-border-strong'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => applyPreset(preset.pair)}
                        title={presetTitleParts.join(' · ')}
                        className="pl-3 pr-1.5 py-1.5 text-xs whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
                      >
                        {preset.label}
                        {freshness.isStale && (
                          <span
                            aria-label={`Stale preset: ${freshness.daysSinceReview} days since review`}
                            className={`text-[10px] font-medium ${isCurrent ? 'text-white/80' : 'text-warn-ink'}`}
                          >
                            stale
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePreset(preset.id)}
                        aria-label={`Delete preset ${preset.label}`}
                        title="Remove preset"
                        className={`pr-2 pl-1 py-1.5 rounded-r-lg cursor-pointer transition-colors ${
                          isCurrent
                            ? 'text-white/75 hover:text-white'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
          </div>

          {stalePresets.length > 0 && (
            <p className="text-[11px] text-warn-ink" role="status">
              {stalePresets.length} preset{stalePresets.length === 1 ? '' : 's'} past the 90-day review cadence
              (oldest {Math.max(...stalePresets.map((p) => getReviewFreshness(p).daysSinceReview ?? 0))} days). Refresh pairings and update
              reviewedAt; run <code className="font-mono">npm run check:presets</code> to validate.
            </p>
          )}

          {isAddingPreset && (
            <form
              onSubmit={submitAddPreset}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsAddingPreset(false);
                  setPresetError(null);
                }
              }}
              className="flex flex-wrap items-end gap-2.5 pt-2.5 border-t border-border-hairline/70"
            >
              <div className="flex-1 min-w-[210px]">
                <label htmlFor="new-preset-label" className="block text-[11px] text-ink-muted mb-1">
                  Preset name ({modelA.shortName} vs {modelB.shortName})
                </label>
                <input
                  id="new-preset-label"
                  type="text"
                  maxLength={70}
                  value={newPresetLabel}
                  onChange={(e) => {
                    setNewPresetLabel(e.target.value);
                    if (presetError) setPresetError(null);
                  }}
                  placeholder="e.g. Local 6B Flash Pair"
                  className="w-full bg-canvas border border-border-hairline rounded-lg px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-lapis focus:outline-none"
                  autoFocus
                />
              </div>
              <div className="w-44">
                <label htmlFor="new-preset-tag" className="block text-[11px] text-ink-muted mb-1">
                  Group note (optional)
                </label>
                <input
                  id="new-preset-tag"
                  type="text"
                  maxLength={32}
                  value={newPresetTag}
                  onChange={(e) => setNewPresetTag(e.target.value)}
                  placeholder="e.g. Mid-Weight Flash"
                  className="w-full bg-canvas border border-border-hairline rounded-lg px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-lapis focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-lapis text-white text-xs font-medium hover:bg-lapis-hover transition-colors cursor-pointer whitespace-nowrap"
              >
                Save preset
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsAddingPreset(false);
                  setPresetError(null);
                }}
                className="px-3 py-1.5 rounded-lg text-xs text-ink-secondary hover:text-ink cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              {presetError && (
                <p className="w-full text-[11px] text-warn-ink">{presetError}</p>
              )}
              <p className="w-full text-[11px] text-ink-muted">
                Presets are stored locally in this browser and can be edited or removed anytime.
              </p>
            </form>
          )}
        </div>
        <WhyCompared>
          Presets pair models from the same weight class so you compare architecture choices at similar memory budgets
          rather than mismatched model sizes. Saving your own pair lets you revisit any head-to-head at any time.
        </WhyCompared>
      </div>

      {viewMode === 'diff' ? (
        <div className="space-y-6">
          {/* Model Selectors */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-surface border border-border-hairline rounded-xl p-4">
              <label htmlFor="select-model-a" className="block text-xs text-ink-muted mb-1.5">
                Architecture A
              </label>
              <select
                id="select-model-a"
                value={modelAId}
                onChange={(e) => onChangeModelA(e.target.value)}
                className="w-full bg-canvas border border-border-hairline rounded-lg px-3 py-2 text-sm font-medium text-ink focus:border-lapis focus:outline-none"
              >
                {WEIGHT_CLASSES.map((wc) => {
                  const group = curatedModels.filter((m) => m.weightClass === wc.id);
                  if (group.length === 0) return null;
                  return (
                    <optgroup key={wc.id} label={`${wc.label} (${wc.range})`}>
                      {group.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} — {m.totalB <= 0 ? 'API-only' : `${m.activeB}B active`}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </div>

            <div className="bg-surface border border-border-hairline rounded-xl p-4">
              <label htmlFor="select-model-b" className="block text-xs text-ink-muted mb-1.5">
                Architecture B
              </label>
              <select
                id="select-model-b"
                value={modelBId}
                onChange={(e) => onChangeModelB(e.target.value)}
                className="w-full bg-canvas border border-border-hairline rounded-lg px-3 py-2 text-sm font-medium text-ink focus:border-lapis focus:outline-none"
              >
                {WEIGHT_CLASSES.map((wc) => {
                  const group = curatedModels.filter((m) => m.weightClass === wc.id);
                  if (group.length === 0) return null;
                  return (
                    <optgroup key={wc.id} label={`${wc.label} (${wc.range})`}>
                      {group.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} — {m.totalB <= 0 ? 'API-only' : `${m.activeB}B active`}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Parity & Key Divergences Strip */}
          <div className="bg-surface border border-border-hairline rounded-xl p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-border-hairline mb-4">
              <h2 className="font-serif text-lg font-medium text-ink inline-flex items-center gap-1.5">
                Key Divergences &amp; Peer Parity
                <Hint termKey="peer-parity" />
              </h2>
              <div className="flex items-center gap-2">
              <span className="text-xs text-ink-muted">
                {sameWeightClass ? 'Matched weight class' : 'Cross-class comparison'} · Architectural overlap{' '}
                <span className="font-mono font-semibold text-ink tabular-nums">{similarityPct}%</span>
              </span>
              <CollapseButton id="compare-divergences" label="key divergences" />
              </div>
            </div>
            <WhyCompared className="mb-4">
              {sameWeightClass
                ? `${modelA.shortName} and ${modelB.shortName} share a weight class, so differences come from architecture and memory strategy rather than raw size.`
                : `${modelA.shortName} and ${modelB.shortName} are in different weight classes — treat this as a scale/strategy contrast, not an apples-to-apples peer comparison.`}
            </WhyCompared>
            {divergencesOpen && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
              <div>
                <div className="text-ink-muted inline-flex items-center gap-1">Active compute delta <Hint termKey="active-params" /></div>
                <div className="font-mono text-base font-semibold text-ink tabular-nums mt-1">
                  {activeDelta === 0
                    ? 'Equal'
                    : `${activeDelta > 0 ? '+' : ''}${activeDelta}B`}
                </div>
                <div className="text-ink-secondary mt-0.5">
                  {modelA.shortName} vs {modelB.shortName}
                </div>
              </div>
              <div>
                <div className="text-ink-muted inline-flex items-center gap-1">VRAM delta ({quant.label}) <Hint termKey="quants" /></div>
                <div className="font-mono text-base font-semibold text-ink tabular-nums mt-1">
                  {vramDelta === 0 ? 'Equal' : `${vramDelta > 0 ? '+' : ''}${vramDelta} GB`}
                </div>
                <div className="text-ink-secondary mt-0.5">
                  Target {hw.shortLabel} · {formatContext(contextLength)} ctx
                </div>
              </div>
              <div>
                <div className="text-ink-muted inline-flex items-center gap-1">Engram / N-gram offload <Hint termKey="engram" /></div>
                <div className="font-mono text-base font-semibold text-ink tabular-nums mt-1">
                  {modelA.engramB}B vs {modelB.engramB}B
                </div>
                <div className="text-ink-secondary mt-0.5">
                  {modelA.engramB > 0 && modelB.engramB > 0
                    ? 'Both offload static tables'
                    : modelA.engramB === 0 && modelB.engramB === 0
                    ? 'Neither uses host offload'
                    : 'Asymmetric memory strategy'}
                </div>
              </div>
              <div>
                <div className="text-ink-muted inline-flex items-center gap-1">Est. decode speed <Hint termKey="tok-s" /></div>
                <div className="font-mono text-base font-semibold text-ink tabular-nums mt-1">
                  {memA.estTokensPerSec ?? '—'} vs {memB.estTokensPerSec ?? '—'}
                </div>
                <div className="text-ink-secondary mt-0.5">tok/s proxy on {hw.shortLabel}</div>
              </div>
            </div>
            )}
          </div>

          {/* Conceptual Architectural Flow Comparison */}
          {(() => {
            const flowA = deriveModelFlowSpec(modelA);
            const flowB = deriveModelFlowSpec(modelB);
            const flowDiffs = getFlowDifferences(modelA, modelB);
            const highlights = {
              offload: flowA.hasOffload !== flowB.hasOffload,
              attn: flowA.attnKind !== flowB.attnKind,
              compute:
                flowA.isDense !== flowB.isDense ||
                flowA.hasShared !== flowB.hasShared ||
                flowA.hasLatent !== flowB.hasLatent,
              loop: flowA.isLooped !== flowB.isLooped,
              drafter: flowA.hasDrafter !== flowB.hasDrafter,
            };
            return (
              <div className="bg-surface border border-border-hairline rounded-xl p-5 space-y-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b border-border-hairline">
                  <div>
                    <h2 className="font-serif text-lg font-medium text-ink inline-flex items-center gap-1.5">
                      Conceptual Token Flow
                      <Hint termKey="moe" />
                    </h2>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      Outlined stages mark where the two architectures take a different path.
                    </p>
                  </div>
                  <CollapseButton id="compare-flow" label="conceptual token flow" />
                </div>
                <FlowComparisonBody>
                  <div className="space-y-3.5">
                    <ModelFlowDiagram model={modelA} variant="wide" highlightDiffs={highlights} />
                    <ModelFlowDiagram model={modelB} variant="wide" highlightDiffs={highlights} />
                    <div className="pt-2 border-t border-border-hairline text-[11px] text-ink-secondary flex flex-wrap gap-x-4 gap-y-1">
                      <span className="font-semibold text-ink">Key flow differences:</span>
                      {flowDiffs.map((d) => (
                        <span key={d}>· {d}</span>
                      ))}
                    </div>
                  </div>
                </FlowComparisonBody>
              </div>
            );
          })()}

          {/* Side-by-Side Architecture Columns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModelDiffColumn
              model={modelA}
              quantId={quantId}
              contextLength={contextLength}
              hardwareId={hardwareId}
              engineId={engineId}
              enableSpeculative={enableSpeculative}
              customEngineMultipliers={customEngineMultipliers}
              customHwUtil={customHwUtil}
              customHardwareProfiles={customHardwareProfiles}
              onNavigate={onNavigate}
            />
            <ModelDiffColumn
              model={modelB}
              quantId={quantId}
              contextLength={contextLength}
              hardwareId={hardwareId}
              engineId={engineId}
              enableSpeculative={enableSpeculative}
              customEngineMultipliers={customEngineMultipliers}
              customHwUtil={customHwUtil}
              customHardwareProfiles={customHardwareProfiles}
              onNavigate={onNavigate}
            />
          </div>
        </div>
      ) : (
        /* Weight-Class Groups View */
        <div className="space-y-6">
          {WEIGHT_CLASSES.map((wc, wcIdx) => {
            const members = curatedModels.filter((m) => m.weightClass === wc.id);
            if (members.length === 0) return null;
            const wcFreshness = getReviewFreshness(wc);
            const wcReviewedLabel = formatReviewedDate(wc.reviewedAt);
            return (
              <section key={wc.id} className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
                <div className="p-5 border-b border-border-hairline flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-mono text-ink-muted">{wc.range}</div>
                    <h2 className="font-serif text-xl font-medium text-ink mt-0.5 inline-flex items-center gap-1.5">
                      {wc.label}
                      {wcIdx === 0 && <Hint termKey="weight-class" />}
                      {wcIdx === 0 && (
                        <span className="text-[11px] font-sans font-normal text-ink-muted inline-flex items-center gap-1 ml-2">
                          Origin badges <Hint termKey="origin-derivation" />
                        </span>
                      )}
                    </h2>
                    <p className="text-sm text-ink-secondary mt-1 max-w-2xl">{wc.description}</p>
                    {wcReviewedLabel && (
                      <p
                        className={`text-[11px] mt-1.5 ${
                          wcFreshness.isStale ? 'text-warn-ink font-medium' : 'text-ink-muted'
                        }`}
                      >
                        Featured pair reviewed {wcReviewedLabel} · {wcFreshness.cadenceDays}d cadence ·{' '}
                        {wc.pairingIntent === 'same-role-weight-class'
                          ? 'same-role weight-class pairing'
                          : wc.pairingIntent}
                        {wcFreshness.isStale
                          ? ` · stale by ${wcFreshness.staleByDays}d (${wcFreshness.daysSinceReview}d since review)`
                          : ''}
                      </p>
                    )}
                    <WhyCompared className="mt-2 max-w-2xl">
                      Models grouped here sit in the same total-parameter class, so comparing them shows how different
                      teams trade off active compute, memory offload, and attention design at a similar footprint.
                    </WhyCompared>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => applyPreset(wc.featuredPair)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-canvas border border-border-hairline text-xs font-medium text-ink hover:border-border-strong transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Open featured diff
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <CollapseButton id={`compare-class-${wc.id}`} label={`${wc.label} table`} />
                  </div>
                </div>

                <ClassTableBody wcId={wc.id}>
                {(() => {
                  const toggleClassSort = (key: 'name' | 'total' | 'active' | 'offload' | 'vram' | 'tps' | 'fit') => {
                    if (classSortKey === key) {
                      setClassSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                    } else {
                      setClassSortKey(key);
                      setClassSortDir(key === 'name' || key === 'vram' || key === 'fit' ? 'asc' : 'desc');
                    }
                  };
                  const sortIcon = (key: 'name' | 'total' | 'active' | 'offload' | 'vram' | 'tps' | 'fit') =>
                    classSortKey !== key ? (
                      <ArrowUpDown className="w-3 h-3 inline ml-1 opacity-45" aria-hidden="true" />
                    ) : classSortDir === 'asc' ? (
                      <ArrowUp className="w-3 h-3 inline ml-1 text-lapis" aria-hidden="true" />
                    ) : (
                      <ArrowDown className="w-3 h-3 inline ml-1 text-lapis" aria-hidden="true" />
                    );
                  const FIT_ORDER: Record<string, number> = {
                    'Fits GPU': 0,
                    'Fits w/ Offload': 1,
                    'Multi-GPU': 2,
                  };
                  const rows = members.map((m) => ({
                    m,
                    est: estimateQuantMemory(
                      m.backboneB,
                      m.engramB,
                      m.activeB,
                      m.kvTier,
                      quantId,
                      contextLength,
                      hardwareId,
                      {
                        engineId,
                        hasDrafter: m.hasDrafter,
                        drafterTypeText: m.extras.drafter,
                        enableSpeculative,
                        customEngineMultipliers,
                        customHwUtil,
                        customHardwareProfiles,
                        modelNameHint: m.name,
                      }
                    ),
                  }));
                  if (classSortKey !== 'default') {
                    rows.sort((a, b) => {
                      let cmp = 0;
                      switch (classSortKey) {
                        case 'name':
                          cmp = a.m.name.localeCompare(b.m.name);
                          break;
                        case 'total':
                          cmp = a.m.totalB - b.m.totalB;
                          break;
                        case 'active':
                          cmp = a.m.activeB - b.m.activeB;
                          break;
                        case 'offload':
                          cmp = a.m.engramB - b.m.engramB;
                          break;
                        case 'vram':
                          cmp = a.est.totalVramGb - b.est.totalVramGb;
                          break;
                        case 'tps':
                          cmp = (a.est.estTokensPerSec ?? -1) - (b.est.estTokensPerSec ?? -1);
                          break;
                        case 'fit':
                          cmp = (FIT_ORDER[a.est.fit] ?? 9) - (FIT_ORDER[b.est.fit] ?? 9);
                          break;
                      }
                      return cmp !== 0
                        ? classSortDir === 'asc'
                          ? cmp
                          : -cmp
                        : a.m.name.localeCompare(b.m.name);
                    });
                  }
                  return (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                      <tr className="border-b border-border-hairline text-[11px] font-medium text-ink-muted bg-canvas/60 select-none">
                        <th className="py-2.5 px-5 cursor-pointer hover:text-ink whitespace-nowrap" aria-sort={classSortKey === 'name' ? (classSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleClassSort('name')}>Architecture{sortIcon('name')}</th>
                        <th className="py-2.5 px-3 text-right cursor-pointer hover:text-ink whitespace-nowrap" aria-sort={classSortKey === 'total' ? (classSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleClassSort('total')}>Total{sortIcon('total')}</th>
                        <th className="py-2.5 px-3 text-right cursor-pointer hover:text-ink whitespace-nowrap" aria-sort={classSortKey === 'active' ? (classSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleClassSort('active')}>Active{sortIcon('active')}</th>
                        <th className="py-2.5 px-3 text-right cursor-pointer hover:text-ink whitespace-nowrap" aria-sort={classSortKey === 'offload' ? (classSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleClassSort('offload')}>Offload{sortIcon('offload')}</th>
                        <th className="py-2.5 px-3">Attention Mix</th>
                        <th className="py-2.5 px-3">Drafter</th>
                        <th className="py-2.5 px-3 text-right cursor-pointer hover:text-ink whitespace-nowrap" aria-sort={classSortKey === 'vram' ? (classSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleClassSort('vram')}>{quant.label} VRAM{sortIcon('vram')}</th>
                        <th className="py-2.5 px-3 text-right cursor-pointer hover:text-ink whitespace-nowrap" aria-sort={classSortKey === 'tps' ? (classSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleClassSort('tps')}>Est. tok/s{sortIcon('tps')}</th>
                        <th className="py-2.5 px-5 text-right cursor-pointer hover:text-ink whitespace-nowrap" aria-sort={classSortKey === 'fit' ? (classSortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => toggleClassSort('fit')}>Fit ({hw.shortLabel}){sortIcon('fit')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline text-xs">
                      {rows.map(({ m, est }) => {
                        const fam = FAMILIES[m.family];
                        return (
                          <tr key={m.id} className="hover:bg-canvas/70 transition-colors">
                            <td className="py-3.5 px-5">
                              <a
                                href={buildAtlasHref({ tab: 'map', model: m.id })}
                                onClick={(e) => {
                                  if (onNavigate && isPlainLeftClick(e)) {
                                    e.preventDefault();
                                    onNavigate({ tab: 'map', model: m.id });
                                  }
                                }}
                                className="font-semibold text-ink hover:text-lapis hover:underline underline-offset-2"
                              >
                                {m.name}
                              </a>
                              <div className="text-[11px] text-ink-muted mt-0.5">{m.org}</div>
                              {(() => {
                                const deriv = getModelDerivation(m);
                                const line = formatDerivationLine(deriv);
                                return (
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                    <span
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-medium leading-none ${ORIGIN_BADGE_STYLES[deriv.kind]}`}
                                    >
                                      <OriginIcon kind={deriv.kind} />
                                      {ORIGIN_SHORT_LABELS[deriv.kind]}
                                    </span>
                                    {line && <span className="text-[10px] text-ink-secondary">{line}</span>}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono tabular-nums text-ink">
                              {m.totalB >= 1000 ? `${(m.totalB / 1000).toFixed(1)}T` : `${m.totalB}B`}
                            </td>
                            <td
                              className="py-3.5 px-3 text-right font-mono font-semibold tabular-nums"
                              style={{ color: fam.ink }}
                            >
                              {m.activeB}B
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono tabular-nums text-ink-secondary">
                              {m.engramB > 0 ? `${m.engramB}B DDR` : '—'}
                            </td>
                            <td className="py-3.5 px-3 text-ink-secondary max-w-[200px]">
                              {m.extras.kv}
                            </td>
                            <td className="py-3.5 px-3 text-ink-secondary">{m.extras.drafter}</td>
                            <td className="py-3.5 px-3 text-right font-mono tabular-nums text-ink">
                              {est.totalVramGb} GB
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono tabular-nums text-ink">
                              {est.estTokensPerSec ?? '—'}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                              {est.fit}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                  );
                })()}
                </ClassTableBody>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
