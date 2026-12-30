import React, { useMemo, useState } from 'react';
import {
  classifyModelDrafter,
  DRAFTER_PARADIGMS,
  SPOT_CHECK_NOTES,
} from '../data/drafters';
import type { CuratedModel, HardwareId, HardwareTarget, QuantId } from '../types/atlas';
import {
  estimateQuantMemory,
  formatContext,
  getHardwareTarget,
  getQuantPreset,
} from '../utils/quantMath';

type WorkloadLens = 'chat' | 'coding' | 'high-batch';

interface DraftersMatrixProps {
  curatedModels: CuratedModel[];
  quantId: QuantId;
  contextLength: number;
  hardwareId: HardwareId;
  engineId: string;
  customEngineMultipliers: Record<string, number>;
  customHwUtil: Record<string, number>;
  customHardwareProfiles: HardwareTarget[];
  onCompareModel: (modelId: string) => void;
}

const SUPPORT_CLASS: Record<string, string> = {
  Native: 'text-emerald-800 font-medium',
  'Partial / PR': 'text-amber-800',
  Planned: 'text-ink-muted',
  No: 'text-ink-muted/70',
};

const CHECK_STATUS_CLASS: Record<'ALIGNED' | 'ADJUSTED' | 'VOLATILE', string> = {
  ALIGNED: 'text-emerald-800',
  ADJUSTED: 'text-lapis',
  VOLATILE: 'text-amber-800',
};

export const DraftersMatrix: React.FC<DraftersMatrixProps> = ({
  curatedModels,
  quantId,
  contextLength,
  hardwareId,
  engineId,
  customEngineMultipliers,
  customHwUtil,
  customHardwareProfiles,
  onCompareModel,
}) => {
  const [workload, setWorkload] = useState<WorkloadLens>('chat');
  const [familyFilter, setFamilyFilter] = useState<string>('all');

  const hw = getHardwareTarget(hardwareId, customHardwareProfiles);
  const quant = getQuantPreset(quantId);

  const visibleParadigms = useMemo(
    () =>
      familyFilter === 'all'
        ? DRAFTER_PARADIGMS
        : DRAFTER_PARADIGMS.filter((p) => p.family === familyFilter),
    [familyFilter]
  );

  const modelRows = useMemo(
    () =>
      curatedModels.map((m) => {
        const paradigm = classifyModelDrafter(m.extras.drafter, m.hasDrafter);
        const hasWeights = m.openness !== 'closed-api' && m.backboneB > 0;
        const baseEst = hasWeights
          ? estimateQuantMemory(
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
                enableSpeculative: false,
                customEngineMultipliers,
                customHwUtil,
                customHardwareProfiles,
                modelNameHint: m.name,
              }
            )
          : null;

        const multForLens =
          !paradigm || !m.hasDrafter
            ? 1.0
            : workload === 'coding'
            ? paradigm.codingMult
            : workload === 'high-batch'
            ? 1.0
            : paradigm.conservativeMult;

        const specEst = hasWeights
          ? estimateQuantMemory(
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
                drafterMultiplierOverride: multForLens,
                enableSpeculative: workload !== 'high-batch',
                customEngineMultipliers,
                customHwUtil,
                customHardwareProfiles,
                modelNameHint: m.name,
              }
            )
          : null;

        return {
          model: m,
          paradigm,
          baseTps: baseEst?.estTokensPerSec ?? null,
          specTps: specEst?.estTokensPerSec ?? null,
          effectiveMult: specEst?.formula.speculativeMultiplier ?? 1.0,
          engineSupportsSpec:
            baseEst && specEst
              ? Boolean(m.hasDrafter && specEst.formula.drafterLabel !== 'None')
              : false,
        };
      }),
    [
      curatedModels,
      quantId,
      contextLength,
      hardwareId,
      engineId,
      customEngineMultipliers,
      customHwUtil,
      customHardwareProfiles,
      workload,
    ]
  );

  return (
    <div className="space-y-6">
      {/* Intro & Workload / Concurrency Lens */}
      <div className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="text-xs text-ink-muted mb-1">
              Speculative Decoding · MTP · Block Diffusion · Feature Heads · Spot-Checked 2026
            </div>
            <h2 className="font-serif text-xl sm:text-2xl font-medium text-ink tracking-tight">
              Drafters &amp; Speculative Decoding Matrix
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed mt-2">
              Single-stream token generation is memory-bandwidth bound. Comparing drafter paradigms matters as much as raw weight size—some double or triple local speed while adding little or zero extra VRAM.
            </p>
          </div>

          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-surface-muted rounded-lg shrink-0"
            role="group"
            aria-label="Workload concurrency lens"
          >
            {(
              [
                { id: 'chat', label: 'Single-Stream Chat' },
                { id: 'coding', label: 'Coding / Edits' },
                { id: 'high-batch', label: 'High Batch (32+)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setWorkload(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-all ${
                  workload === opt.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scannable Key Takeaways */}
        <ul className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-border-hairline text-xs text-ink-secondary leading-relaxed list-disc pl-4">
          <li>
            <strong className="text-ink font-medium">Low concurrency wins:</strong> Parallel block drafters (DFlash2, DSpark, DFly2) and EAGLE-3 routinely hit 2×–4.9× speedups at batch 1–4.
          </li>
          <li>
            <strong className="text-ink font-medium">High concurrency flips:</strong> At 32+ concurrent users, GPUs turn compute-bound and speculative verification can dip below 1.0× unless disabled.
          </li>
          <li>
            <strong className="text-ink font-medium">Engine gap on home rigs:</strong> SGLang/vLLM lead block-diffusion drafters; <code className="font-mono text-ink">llama.cpp</code> is most reliable for external draft models and zero-VRAM N-gram lookup.
          </li>
        </ul>
      </div>

      {/* Paradigm Comparative Matrix */}
      <section className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-lg font-medium text-ink">
              Drafter Paradigm Comparison
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Active lens:{' '}
              {workload === 'chat'
                ? 'Single-stream mixed chat (conservative multiplier)'
                : workload === 'coding'
                ? 'Repetitive coding / structured JSON (high acceptance)'
                : 'High concurrency (batch 32+, compute-bound caveat)'}
            </p>
          </div>
          <select
            aria-label="Filter drafter family"
            value={familyFilter}
            onChange={(e) => setFamilyFilter(e.target.value)}
            className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
          >
            <option value="all">All families ({DRAFTER_PARADIGMS.length})</option>
            <option value="Block Diffusion">Block Diffusion</option>
            <option value="Native MTP">Native MTP</option>
            <option value="Feature Head">Feature Head</option>
            <option value="External Model">External Model</option>
            <option value="Heuristic">Heuristic</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[980px]">
            <thead>
              <tr className="border-b border-border-hairline bg-canvas/80 text-[11px] font-semibold text-ink-muted">
                <th className="py-2.5 px-5">Paradigm</th>
                <th className="py-2.5 px-3">Extra VRAM / KV</th>
                <th className="py-2.5 px-3">Acceptance</th>
                <th className="py-2.5 px-3 text-right">
                  {workload === 'high-batch' ? 'Batch 32+' : workload === 'coding' ? 'Code Est.' : 'Batch-1 Range'}
                </th>
                <th className="py-2.5 px-3">llama.cpp</th>
                <th className="py-2.5 px-3">vLLM</th>
                <th className="py-2.5 px-3">SGLang</th>
                <th className="py-2.5 px-5">Best For &amp; Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline text-xs">
              {visibleParadigms.map((p) => (
                <tr key={p.id} className="hover:bg-canvas/70 transition-colors align-top">
                  <td className="py-3 px-5">
                    <div className="font-semibold text-ink">{p.name}</div>
                    <div className="text-[11px] text-ink-muted mt-0.5">{p.family} · {p.lossless}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="text-ink">{p.extraVram}</div>
                    <div className="text-[11px] text-ink-muted mt-0.5">{p.kvOverhead}</div>
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-ink-secondary tabular-nums">
                    {p.acceptanceRange}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-semibold text-ink tabular-nums whitespace-nowrap">
                    {workload === 'high-batch'
                      ? p.highBatchRange
                      : workload === 'coding'
                      ? `${p.codingMult.toFixed(1)}×`
                      : p.singleStreamRange}
                  </td>
                  <td className={`py-3 px-3 whitespace-nowrap ${SUPPORT_CLASS[p.llamaCppSupport]}`}>
                    {p.llamaCppSupport}
                  </td>
                  <td className={`py-3 px-3 whitespace-nowrap ${SUPPORT_CLASS[p.vllmSupport]}`}>
                    {p.vllmSupport}
                  </td>
                  <td className={`py-3 px-3 whitespace-nowrap ${SUPPORT_CLASS[p.sglangSupport]}`}>
                    {p.sglangSupport}
                  </td>
                  <td className="py-3 px-5 max-w-[260px]">
                    <div className="text-ink-secondary">{p.bestFor}</div>
                    <div className="text-[11px] text-ink-muted mt-0.5">{p.statusNote}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Per-Model Drafter Coverage Table */}
      <section className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-medium text-ink">
              Curated Models: Drafter Impact on {hw.shortLabel}
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Baseline vs speculative decode estimate at {quant.label} · {formatContext(contextLength)} ctx · active engine settings.
            </p>
          </div>
          <span className="font-mono text-[11px] text-ink-muted tabular-nums">
            {modelRows.length} models
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-border-hairline bg-canvas/80 text-[11px] font-semibold text-ink-muted">
                <th className="py-2.5 px-5">Model</th>
                <th className="py-2.5 px-3">Listed Drafter</th>
                <th className="py-2.5 px-3">Paradigm</th>
                <th className="py-2.5 px-3 text-right">AR Base</th>
                <th className="py-2.5 px-3 text-right">Spec. Est.</th>
                <th className="py-2.5 px-5 text-right">Multiplier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline text-xs">
              {modelRows.map(({ model, paradigm, baseTps, specTps, effectiveMult, engineSupportsSpec }) => (
                <tr
                  key={model.id}
                  onClick={() => onCompareModel(model.id)}
                  className="hover:bg-canvas/75 transition-colors cursor-pointer"
                >
                  <td className="py-3 px-5">
                    <div className="font-semibold text-ink">{model.shortName}</div>
                    <div className="text-[11px] text-ink-muted">{model.org}</div>
                  </td>
                  <td className="py-3 px-3 text-ink-secondary">{model.extras.drafter}</td>
                  <td className="py-3 px-3 text-ink-secondary">
                    {paradigm ? paradigm.name : 'Standard AR'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary">
                    {baseTps !== null ? `~${baseTps}` : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-ink">
                    {specTps !== null ? `~${specTps}` : '—'}
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums whitespace-nowrap">
                    {specTps === null ? (
                      <span className="text-ink-muted">API</span>
                    ) : effectiveMult > 1.0 ? (
                      <span className="text-emerald-800 font-semibold">{effectiveMult.toFixed(2)}×</span>
                    ) : model.hasDrafter && !engineSupportsSpec && workload !== 'high-batch' ? (
                      <span className="text-amber-800">1.00× (eng off)</span>
                    ) : (
                      <span className="text-ink-muted">1.00×</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Veracity & Community Spot-Check Analysis */}
      <section className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4">
        <div className="pb-3 border-b border-border-hairline">
          <h3 className="font-serif text-lg font-medium text-ink">
            Veracity &amp; Community Spot-Check Notes
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Sanity checks comparing our hardware bandwidth index and drafter priors against published vendor specs and community reports.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {SPOT_CHECK_NOTES.map((note) => (
            <div
              key={note.area}
              className="bg-canvas border border-border-hairline rounded-lg p-4 space-y-2.5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="text-xs font-semibold text-ink">{note.area}</h4>
                <span className={`font-mono text-[10px] font-semibold ${CHECK_STATUS_CLASS[note.status]}`}>
                  {note.status}
                </span>
              </div>
              <ul className="space-y-1.5 text-[11.5px] text-ink-secondary leading-relaxed list-disc pl-4">
                {note.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
