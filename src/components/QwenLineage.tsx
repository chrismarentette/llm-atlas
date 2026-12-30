import React from 'react';
import { ArrowRight } from 'lucide-react';
import { QWEN_STAGES } from '../data/moeAtlas';

interface QwenLineageProps {
  onOpenCompare: (modelId: string) => void;
}

export const QwenLineage: React.FC<QwenLineageProps> = ({ onOpenCompare }) => {
  return (
    <div className="space-y-6">
      {/* Chapter Intro */}
      <div className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <div className="text-xs text-ink-muted mb-1">4-Stage Architectural Monograph</div>
          <h2 className="font-serif text-2xl sm:text-3xl font-medium text-ink tracking-tight">
            Qwen3 to Qwen4 Evolution
          </h2>
          <p className="text-sm text-ink-secondary leading-relaxed mt-2">
            How Alibaba&apos;s sparse lineup progressed from uniform softmax GQA MoEs to a production 3:1 Gated DeltaNet
            and Qwen Sparse Attention (QSA) stack with Gated Residuals, DDR-offloaded N-gram memory, and Muon training.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenCompare('qwen38-flash-next')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-lapis text-white text-xs font-medium hover:bg-lapis-hover transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          Compare Qwen3.8-Flash-Next vs Mistral 5 Nano
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* 4-Stage Editorial Timeline Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {QWEN_STAGES.map((s) => (
          <article
            key={s.stage}
            className="bg-surface border border-border-hairline rounded-xl p-5 flex flex-col justify-between gap-5"
          >
            <div className="space-y-3.5">
              <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-border-hairline">
                <span
                  className="font-mono text-xs font-semibold tabular-nums atlas-accent-text"
                  style={{ '--accent-color': s.accent } as React.CSSProperties}
                >
                  {s.stage}
                </span>
                <span className="text-[11px] text-ink-muted text-right">{s.badge}</span>
              </div>

              <div>
                <h3 className="font-serif text-lg font-medium text-ink leading-snug">{s.title}</h3>
                <div className="font-mono text-xs text-ink-muted mt-0.5 tabular-nums">{s.models}</div>
              </div>

              {/* Mini Repeating 4-Layer Block Schematic */}
              <div>
                <div className="text-[10px] text-ink-muted mb-1.5">Repeating 4-layer block</div>
                <div className="flex items-center gap-1" aria-label={`Layer pattern for ${s.title}`}>
                  {s.blocks.map((blk, i) => (
                    <div
                      key={`${s.stage}-blk-${i}`}
                      className="h-7 rounded flex items-center justify-center font-mono text-[10px] font-medium text-white"
                      style={{ flex: blk.flex, backgroundColor: blk.color }}
                    >
                      {blk.label}
                    </div>
                  ))}
                </div>
              </div>

              {/* Delta Strip */}
              <div className="py-1.5 px-2.5 rounded-md bg-canvas border border-border-hairline text-xs font-mono text-ink">
                {s.delta}
              </div>

              <ul className="space-y-2 pt-1">
                {s.bullets.map((bullet) => (
                  <li key={bullet} className="text-xs text-ink-secondary leading-relaxed flex items-start gap-2">
                    <span className="text-ink-muted shrink-0 select-none" aria-hidden="true">
                      –
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => onOpenCompare(s.targetModelId)}
              className="pt-3 border-t border-border-hairline text-xs font-medium text-lapis hover:underline inline-flex items-center gap-1.5 cursor-pointer self-start"
            >
              Inspect in Compare
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </article>
        ))}
      </div>

      {/* Subsystem Delta Reference Table */}
      <section className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline">
          <h3 className="font-serif text-lg font-medium text-ink">
            Subsystem Deltas Across Qwen Generations
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-border-hairline bg-canvas/70 text-[11px] font-semibold text-ink-muted">
                <th className="py-3 px-5">Subsystem</th>
                <th className="py-3 px-4">Stage 01 · Qwen3</th>
                <th className="py-3 px-4">Stage 02 · Qwen3.5 / 3.8-Max</th>
                <th className="py-3 px-4 text-ink">Stage 03 · Qwen3.8-Flash-Next</th>
                <th className="py-3 px-5 text-lapis">Stage 04 · Qwen4</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline text-xs text-ink-secondary">
              <tr>
                <td className="py-3.5 px-5 font-semibold text-ink">Attention Mix</td>
                <td className="py-3.5 px-4">100% Pure Softmax GQA</td>
                <td className="py-3.5 px-4">3:1 Gated DeltaNet + Gated Attn</td>
                <td className="py-3.5 px-4 text-ink font-medium">3:1 Gated DeltaNet + QSA (MQA Indexer)</td>
                <td className="py-3.5 px-5 text-lapis font-medium">Production 3:1 GDN + QSA</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-semibold text-ink">MoE Routing</td>
                <td className="py-3.5 px-4">128E (top-8, no shared)</td>
                <td className="py-3.5 px-4">256–512E (top-8/10 + 1 shared)</td>
                <td className="py-3.5 px-4 text-ink font-medium">Ultra-sparse 125B-A6B (+ shared)</td>
                <td className="py-3.5 px-5 text-lapis font-medium">Ultra-sparse 35B-A3B (+ shared)</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-semibold text-ink">Residual &amp; Pos.</td>
                <td className="py-3.5 px-4">Standard Residual, Full RoPE</td>
                <td className="py-3.5 px-4">Standard Residual, 25% Partial RoPE</td>
                <td className="py-3.5 px-4 text-ink font-medium">Gated Residual, Partial RoPE</td>
                <td className="py-3.5 px-5 text-lapis font-medium">Gated Residual, Partial RoPE</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-semibold text-ink">Memory &amp; Drafting</td>
                <td className="py-3.5 px-4">None</td>
                <td className="py-3.5 px-4">Multi-Token Prediction (MTP)</td>
                <td className="py-3.5 px-4 text-ink font-medium">51B N-gram (DDR offload) + 4B MTP</td>
                <td className="py-3.5 px-5 text-lapis font-medium">20B N-gram PLE (DDR offload) + MTP</td>
              </tr>
              <tr>
                <td className="py-3.5 px-5 font-semibold text-ink">Optimizer</td>
                <td className="py-3.5 px-4">AdamW</td>
                <td className="py-3.5 px-4">AdamW</td>
                <td className="py-3.5 px-4 text-ink font-medium">Muon + AdamW Hybrid</td>
                <td className="py-3.5 px-5 text-lapis font-medium">Muon + AdamW Hybrid</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
