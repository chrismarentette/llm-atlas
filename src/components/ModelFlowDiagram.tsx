import React from 'react';
import {
  ArrowRight,
  ArrowRightToLine,
  Database,
  FastForward,
  Layers,
  LayoutGrid,
  RefreshCw,
  Square,
} from 'lucide-react';
import { FAMILIES } from '../data/moeAtlas';
import type { CuratedModel } from '../types/atlas';

interface FlowSpec {
  isUndisclosed: boolean;
  isDense: boolean;
  hasOffload: boolean;
  offloadLabel: string;
  attnLabel: string;
  attnSub: string;
  attnKind: 'hybrid' | 'mla' | 'sparse' | 'standard';
  computeLabel: string;
  computeSub: string;
  activeCells: number;
  totalCells: number;
  hasShared: boolean;
  sharedCount: number;
  hasLatent: boolean;
  hasResidual: boolean;
  isLooped: boolean;
  loopLabel: string;
  hasDrafter: boolean;
  drafterLabel: string;
}

function summarizeDrafter(raw: string): string {
  const s = raw.trim();
  if (!s || /^none\b|^n\/a\b|^—/i.test(s)) return 'MTP / Drafter';
  if (/dflash/i.test(s)) return 'DFlash draft';
  if (/dspark/i.test(s)) return 'DSpark draft';
  if (/eagle/i.test(s)) return 'EAGLE draft';
  if (/mtp/i.test(s)) return 'MTP heads';
  if (/spec/i.test(s)) return 'Spec draft';
  return s.length > 18 ? `${s.slice(0, 17)}…` : s;
}

export function deriveModelFlowSpec(model: CuratedModel): FlowSpec {
  const isUndisclosed = model.totalB <= 0;
  const isDense = !isUndisclosed && (model.architectureType === 'dense' || model.experts.total <= 1);
  const hasOffload = model.engramB > 0 || model.tech.engram > 0;
  const offloadLabel =
    model.engramB > 0
      ? `${model.engramB}B DDR`
      : model.tech.engram > 0
      ? 'N-gram / PLE'
      : 'In VRAM';

  let attnKind: FlowSpec['attnKind'] = 'standard';
  let attnLabel = 'Full Attn';
  let attnSub = 'Standard KV';
  if (isUndisclosed) {
    attnLabel = 'Unknown';
    attnSub = 'Closed API';
  } else if (model.kvTier === 'hybrid-linear' || model.tech.hybridLinear === 2) {
    attnKind = 'hybrid';
    attnLabel = 'Hybrid';
    attnSub = 'Linear + Attn';
  } else if (model.kvTier === 'sparse-csa' || model.tech.sparseAttn === 2) {
    attnKind = 'sparse';
    attnLabel = 'Sparse Attn';
    attnSub = 'Selective KV';
  } else if (model.kvTier === 'mla') {
    attnKind = 'mla';
    attnLabel = 'MLA';
    attnSub = 'Compressed KV';
  } else if (model.tech.hybridLinear === 1) {
    attnKind = 'hybrid';
    attnLabel = 'Mixed Attn';
    attnSub = 'Partial linear';
  }

  const totalCells = isDense || isUndisclosed ? 0 : 12;
  const activeRatio =
    !isDense && !isUndisclosed && model.experts.total > 0
      ? Math.max(0, Math.min(1, model.experts.activeRouted / model.experts.total))
      : 0;
  const activeCells = totalCells > 0 ? Math.max(1, Math.round(activeRatio * totalCells)) : 0;

  const computeLabel = isUndisclosed
    ? 'Closed FFN'
    : isDense
    ? 'Dense FFN'
    : `${model.experts.activeRouted}/${model.experts.total} MoE`;

  const computeSub = isUndisclosed
    ? 'Undisclosed'
    : isDense
    ? `${model.activeB}B all active`
    : `${model.activeB}B active${model.experts.latent ? ' · Latent' : ''}`;

  const hasShared = !isDense && !isUndisclosed && model.experts.shared > 0;
  const hasDrafter = model.hasDrafter || model.tech.drafter > 0;
  const drafterLabel = hasDrafter ? summarizeDrafter(model.extras.drafter) : '1 tok/pass';

  return {
    isUndisclosed,
    isDense,
    hasOffload,
    offloadLabel,
    attnLabel,
    attnSub,
    attnKind,
    computeLabel,
    computeSub,
    activeCells,
    totalCells,
    hasShared,
    sharedCount: model.experts.shared,
    hasLatent: model.experts.latent,
    hasResidual: model.tech.residual > 0,
    isLooped: model.looped,
    loopLabel: model.loopDesc ? model.loopDesc.split('—')[0].trim().slice(0, 22) : 'Reused layers',
    hasDrafter,
    drafterLabel,
  };
}

export function getFlowDifferences(a: CuratedModel, b: CuratedModel): string[] {
  const fa = deriveModelFlowSpec(a);
  const fb = deriveModelFlowSpec(b);
  const diffs: string[] = [];
  if (fa.isUndisclosed || fb.isUndisclosed) {
    diffs.push('One or both models have closed internals (flow shown conceptually)');
    return diffs;
  }
  if (fa.hasOffload !== fb.hasOffload) {
    diffs.push(
      fa.hasOffload
        ? `${a.shortName} offloads static memory (${fa.offloadLabel}); ${b.shortName} stays in VRAM`
        : `${b.shortName} offloads static memory (${fb.offloadLabel}); ${a.shortName} stays in VRAM`
    );
  }
  if (fa.attnKind !== fb.attnKind) {
    diffs.push(`Attention differs: ${fa.attnLabel} vs ${fb.attnLabel}`);
  }
  if (fa.isDense !== fb.isDense) {
    diffs.push(fa.isDense ? `Dense vs sparse MoE routing` : `Sparse MoE routing vs dense`);
  } else if (!fa.isDense && (fa.hasShared !== fb.hasShared || fa.hasLatent !== fb.hasLatent)) {
    const parts: string[] = [];
    if (fa.hasShared !== fb.hasShared) parts.push('shared expert');
    if (fa.hasLatent !== fb.hasLatent) parts.push('LatentMoE projection');
    diffs.push(`MoE structure differs (${parts.join(' & ')})`);
  }
  if (fa.isLooped !== fb.isLooped) {
    diffs.push(fa.isLooped ? `${a.shortName} loops layers for extra depth` : `${b.shortName} loops layers for extra depth`);
  }
  if (fa.hasDrafter !== fb.hasDrafter) {
    diffs.push(
      fa.hasDrafter
        ? `${a.shortName} uses multi-token draft/verify (${fa.drafterLabel})`
        : `${b.shortName} uses multi-token draft/verify (${fb.drafterLabel})`
    );
  }
  if (diffs.length === 0) {
    diffs.push('Similar high-level token flow — main differences are scale, routing ratio, and training');
  }
  return diffs;
}

interface ModelFlowDiagramProps {
  model: CuratedModel;
  /** Compact fits cleanly inside the Map inspector sidebar; wide fits Compare 2-Way Diff. */
  variant?: 'compact' | 'wide';
  /** Optional stage-difference flags when comparing side by side. */
  highlightDiffs?: {
    offload?: boolean;
    attn?: boolean;
    compute?: boolean;
    loop?: boolean;
    drafter?: boolean;
  };
}

export const ModelFlowDiagram: React.FC<ModelFlowDiagramProps> = ({
  model,
  variant = 'compact',
  highlightDiffs,
}) => {
  const spec = deriveModelFlowSpec(model);
  const fam = FAMILIES[model.family];
  const isWide = variant === 'wide';

  const stageBase =
    'rounded-lg border px-2.5 py-2 transition-colors min-w-0 flex flex-col justify-between';

  return (
    <div className={isWide ? 'space-y-1.5' : 'space-y-2'}>
      {isWide && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: fam.ink }}
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-ink truncate">{model.shortName}</span>
            <span className="text-[10.5px] font-mono text-ink-muted tabular-nums">
              {spec.isUndisclosed ? 'API' : `${model.totalDisplay} · ${model.activeDisplay}`}
            </span>
          </div>
          {spec.hasResidual && (
            <span className="text-[10px] font-mono text-ink-muted">
              Residual shortcut active
            </span>
          )}
        </div>
      )}

      {/* Main horizontal token-flow lane */}
      <div
        className={`relative rounded-xl border border-border-hairline bg-canvas p-2.5 ${
          spec.isLooped ? 'pb-6' : ''
        }`}
        aria-label={`Conceptual token flow for ${model.name}`}
      >
        <div
          className={`grid gap-1.5 items-stretch ${
            isWide
              ? 'grid-cols-2 sm:grid-cols-[minmax(95px,1fr)_auto_minmax(108px,1.05fr)_auto_minmax(150px,1.45fr)_auto_minmax(100px,1fr)]'
              : 'grid-cols-2'
          }`}
        >
          {/* Stage 1: Input + Optional Offload Table */}
          <div
            className={`${stageBase} ${
              spec.hasOffload
                ? 'bg-surface border-dashed border-border-strong'
                : 'bg-surface border-border-hairline'
            } ${highlightDiffs?.offload ? 'ring-1 ring-lapis/50' : ''}`}
            title={
              spec.hasOffload
                ? `Static lookup memory offloaded to host RAM (${model.extras.memory})`
                : 'Token embeddings stay in GPU VRAM'
            }
          >
            <div className="text-[9.5px] uppercase tracking-wider text-ink-muted font-medium inline-flex items-center gap-1">
              {spec.hasOffload ? (
                <Database className="w-2.5 h-2.5 shrink-0 opacity-75" aria-hidden="true" />
              ) : (
                <ArrowRightToLine className="w-2.5 h-2.5 shrink-0 opacity-75" aria-hidden="true" />
              )}
              1 · Input
            </div>
            <div className="text-[11px] font-semibold text-ink leading-tight mt-0.5 truncate">
              {spec.hasOffload ? 'Token + Table' : 'Token'}
            </div>
            <div className="text-[10px] font-mono text-ink-secondary leading-tight mt-0.5 truncate">
              {spec.offloadLabel}
            </div>
          </div>

          {isWide && (
            <div className="hidden sm:flex items-center justify-center text-ink-muted/70">
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
          )}

          {/* Stage 2: Attention / Context Mixing */}
          <div
            className={`${stageBase} bg-surface ${
              spec.attnKind !== 'standard' && !spec.isUndisclosed
                ? 'border-border-strong'
                : 'border-border-hairline'
            } ${highlightDiffs?.attn ? 'ring-1 ring-lapis/50' : ''}`}
            title={`Context & KV strategy: ${model.extras.kv}`}
          >
            <div className="text-[9.5px] uppercase tracking-wider text-ink-muted font-medium inline-flex items-center gap-1">
              <Layers className="w-2.5 h-2.5 shrink-0 opacity-75" aria-hidden="true" />
              2 · Context
            </div>
            <div className="text-[11px] font-semibold text-ink leading-tight mt-0.5 truncate">
              {spec.attnLabel}
            </div>
            <div className="text-[10px] font-mono text-ink-secondary leading-tight mt-0.5 truncate">
              {spec.attnSub}
            </div>
          </div>

          {isWide && (
            <div className="hidden sm:flex items-center justify-center text-ink-muted/70">
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
          )}

          {/* Stage 3: Feed-Forward / Expert Routing */}
          <div
            className={`${stageBase} ${
              spec.isUndisclosed
                ? 'bg-surface border-dashed border-border-hairline'
                : 'bg-surface border-border-strong'
            } ${highlightDiffs?.compute ? 'ring-1 ring-lapis/50' : ''}`}
            title={
              spec.isUndisclosed
                ? 'Closed API weights and routing are not published'
                : spec.isDense
                ? `Every parameter runs on every token (${model.activeB}B)`
                : `Router activates ${model.experts.activeRouted} of ${model.experts.total} experts${
                    model.experts.shared > 0 ? ` plus ${model.experts.shared} shared` : ''
                  }`
            }
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9.5px] uppercase tracking-wider text-ink-muted font-medium inline-flex items-center gap-1">
                {spec.isDense ? (
                  <Square className="w-2.5 h-2.5 shrink-0 opacity-75" aria-hidden="true" />
                ) : (
                  <LayoutGrid className="w-2.5 h-2.5 shrink-0 opacity-75" aria-hidden="true" />
                )}
                3 · Compute
              </span>
              {spec.hasShared && (
                <span className="text-[9px] font-mono text-ink-secondary">
                  +{spec.sharedCount}S
                </span>
              )}
            </div>

            <div className="text-[11px] font-semibold text-ink leading-tight mt-0.5 truncate">
              {spec.computeLabel}
            </div>

            {/* Visual active-vs-idle expert mini-grid */}
            {spec.isUndisclosed ? (
              <div className="h-2 mt-1.5 rounded bg-surface-muted border border-dashed border-border-strong" />
            ) : spec.isDense ? (
              <div
                className="h-2 mt-1.5 rounded-sm w-full"
                style={{ backgroundColor: fam.ink }}
                aria-label="All dense weights active"
              />
            ) : (
              <div className="flex items-center gap-1 mt-1.5" aria-label={`${spec.activeCells} of ${spec.totalCells} routed experts active`}>
                <div className="grid grid-cols-6 gap-[2px] flex-1">
                  {Array.from({ length: spec.totalCells }).map((_, i) => (
                    <span
                      key={i}
                      className="h-1.5 rounded-[1px]"
                      style={{
                        backgroundColor: i < spec.activeCells ? fam.ink : 'var(--color-border-hairline)',
                      }}
                    />
                  ))}
                </div>
                {spec.hasShared && (
                  <span
                    className="w-1.5 h-3.5 rounded-[1px] shrink-0"
                    style={{ backgroundColor: 'var(--color-ink)' }}
                    title="Always-on shared expert"
                  />
                )}
              </div>
            )}

            <div className="text-[9.5px] font-mono text-ink-muted leading-tight mt-1 truncate">
              {spec.computeSub}
            </div>
          </div>

          {isWide && (
            <div className="hidden sm:flex items-center justify-center text-ink-muted/70">
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
          )}

          {/* Stage 4: Output / Optional Multi-Token Drafting */}
          <div
            className={`${stageBase} ${
              spec.hasDrafter
                ? 'bg-surface border-border-strong'
                : 'bg-surface border-border-hairline'
            } ${highlightDiffs?.drafter ? 'ring-1 ring-lapis/50' : ''}`}
            title={
              spec.hasDrafter
                ? `Speculative / multi-token prediction: ${model.extras.drafter}`
                : 'Standard single-token next-token prediction'
            }
          >
            <div className="text-[9.5px] uppercase tracking-wider text-ink-muted font-medium inline-flex items-center gap-1">
              {spec.hasDrafter ? (
                <FastForward className="w-2.5 h-2.5 shrink-0 opacity-75" aria-hidden="true" />
              ) : (
                <ArrowRight className="w-2.5 h-2.5 shrink-0 opacity-75" aria-hidden="true" />
              )}
              4 · Output
            </div>
            <div className="text-[11px] font-semibold text-ink leading-tight mt-0.5 truncate">
              {spec.hasDrafter ? 'Draft + Verify' : 'Next Token'}
            </div>
            <div className="text-[10px] font-mono text-ink-secondary leading-tight mt-0.5 truncate">
              {spec.drafterLabel}
            </div>
          </div>
        </div>

        {/* Looped depth return indicator */}
        {spec.isLooped && (
          <div
            className={`absolute left-3 right-3 bottom-1.5 flex items-center justify-center gap-1.5 text-[10px] font-mono ${
              highlightDiffs?.loop ? 'text-lapis font-semibold' : 'text-ink-secondary'
            }`}
            title={model.loopDesc ?? 'Same physical layers run multiple passes per token'}
          >
            <span className="flex-1 border-t border-dashed border-border-strong" aria-hidden="true" />
            <span className="inline-flex items-center gap-1 px-1.5 bg-canvas">
              <RefreshCw className="w-2.5 h-2.5" aria-hidden="true" />
              Looped pass ({spec.loopLabel})
            </span>
            <span className="flex-1 border-t border-dashed border-border-strong" aria-hidden="true" />
          </div>
        )}
      </div>
    </div>
  );
};
