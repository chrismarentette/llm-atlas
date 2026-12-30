import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { FAMILIES, TECHNIQUES, WEIGHT_CLASSES } from '../data/moeAtlas';
import type { CuratedModel, HardwareId, HardwareTarget, QuantId, TechniqueId } from '../types/atlas';
import { findClosestPeers } from '../utils/quantMath';
import { ARCH_TYPE_LABELS, getModelArchType, getModelOpenness, OPENNESS_LABELS } from './CuratedListDrawer';
import { DraftersMatrix } from './DraftersMatrix';
import { Hint } from './ProgressiveDisclosure';

interface SimilarityMatrixProps {
  curatedModels: CuratedModel[];
  onOpenCuratedManager: () => void;
  onComparePair: (idA: string, idB: string) => void;
  onCompareModel: (id: string) => void;
  quantId: QuantId;
  contextLength: number;
  hardwareId: HardwareId;
  engineId: string;
  customEngineMultipliers: Record<string, number>;
  customHwUtil: Record<string, number>;
  customHardwareProfiles: HardwareTarget[];
}

export const SimilarityMatrix: React.FC<SimilarityMatrixProps> = ({
  curatedModels,
  onOpenCuratedManager,
  onComparePair,
  onCompareModel,
  quantId,
  contextLength,
  hardwareId,
  engineId,
  customEngineMultipliers,
  customHwUtil,
  customHardwareProfiles,
}) => {
  const [matrixView, setMatrixView] = useState<'techniques' | 'drafters'>('techniques');
  const [selectedTech, setSelectedTech] = useState<TechniqueId | null>(null);
  const [hoveredCol, setHoveredCol] = useState<TechniqueId | null>(null);
  const [groupBy, setGroupBy] = useState<'weightClass' | 'family' | 'archType' | 'openness'>('weightClass');
  const [peerTargetId, setPeerTargetId] = useState<string>('deepseek-v41-flash');

  const activeTech = useMemo(
    () => TECHNIQUES.find((t) => t.id === selectedTech) ?? null,
    [selectedTech]
  );

  const adoptingCount = useMemo(() => {
    if (!selectedTech) return 0;
    return curatedModels.filter((m) => m.tech[selectedTech] > 0).length;
  }, [selectedTech, curatedModels]);

  const orderedModels = useMemo(() => {
    if (groupBy === 'weightClass') {
      const order: Record<string, number> = {
        compact: 0,
        'mid-flash': 1,
        'heavy-engram': 2,
        frontier: 3,
      };
      return [...curatedModels].sort(
        (a, b) => (order[a.weightClass] ?? 9) - (order[b.weightClass] ?? 9) || b.totalB - a.totalB
      );
    }
    if (groupBy === 'archType') {
      return [...curatedModels].sort(
        (a, b) =>
          getModelArchType(a).localeCompare(getModelArchType(b)) || b.totalB - a.totalB
      );
    }
    if (groupBy === 'openness') {
      return [...curatedModels].sort(
        (a, b) =>
          getModelOpenness(a).localeCompare(getModelOpenness(b)) || b.totalB - a.totalB
      );
    }
    return [...curatedModels].sort(
      (a, b) => a.familyLabel.localeCompare(b.familyLabel) || b.totalB - a.totalB
    );
  }, [groupBy, curatedModels]);

  const peerTarget = useMemo(
    () => curatedModels.find((m) => m.id === peerTargetId) ?? curatedModels[0] ?? null,
    [peerTargetId, curatedModels]
  );

  const closestPeers = useMemo(
    () => (peerTarget ? findClosestPeers(peerTarget, curatedModels, 3) : []),
    [peerTarget, curatedModels]
  );

  if (curatedModels.length === 0) {
    return (
      <div className="bg-surface border border-border-hairline rounded-xl p-10 text-center space-y-3">
        <h2 className="font-serif text-xl font-medium text-ink">No models in your curated matrix</h2>
        <p className="text-sm text-ink-secondary max-w-md mx-auto">
          Add your own open-weight, open-source, dense, MoE, or closed API models — or restore the default baseline list.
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

  return (
    <div className="space-y-6">
      {/* Sub-view switcher: Architecture Techniques vs Speculative Drafters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center p-1 bg-surface-muted rounded-lg"
          role="group"
          aria-label="Matrix view mode"
        >
          <button
            type="button"
            onClick={() => setMatrixView('techniques')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-all ${
              matrixView === 'techniques'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Techniques &amp; Traits
          </button>
          <button
            type="button"
            onClick={() => setMatrixView('drafters')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-all ${
              matrixView === 'drafters'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Drafters &amp; MTP
          </button>
        </div>
        <button
          type="button"
          onClick={onOpenCuratedManager}
          className="text-xs font-medium text-lapis hover:underline cursor-pointer"
        >
          Manage curated list ({curatedModels.length})
        </button>
      </div>

      {matrixView === 'drafters' ? (
        <DraftersMatrix
          curatedModels={curatedModels}
          quantId={quantId}
          contextLength={contextLength}
          hardwareId={hardwareId}
          engineId={engineId}
          customEngineMultipliers={customEngineMultipliers}
          customHwUtil={customHwUtil}
          customHardwareProfiles={customHardwareProfiles}
          onCompareModel={onCompareModel}
        />
      ) : (
        <>
          {/* Technique Inspector Banner + Grouping Control */}
      <div className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="text-xs text-ink-muted mb-1">
              {activeTech
                ? `Adopted by ${adoptingCount} of ${curatedModels.length} curated models`
                : '8 Core Innovations · Select any column header to highlight adopters'}
            </div>
            <h2 className="font-serif text-xl sm:text-2xl font-medium text-ink tracking-tight">
              {activeTech ? activeTech.full : 'Architecture & Technique Matrix'}
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed mt-2">
              {activeTech
                ? activeTech.desc
                : 'Compare open-weight, open-source, dense, MoE, hybrid, and closed API reference entries across hybrid recurrence, compressed attention, offloaded memory, residual streams, drafters, and native FP4 or Muon optimization.'}
            </p>
          </div>

          <div className="flex flex-col items-end gap-2 shrink-0">
            <div className="flex flex-wrap items-center justify-end gap-1 p-1 bg-surface-muted rounded-lg" role="group" aria-label="Matrix grouping">
              {(
                [
                  { id: 'weightClass', label: 'Weight Class' },
                  { id: 'family', label: 'Family' },
                  { id: 'archType', label: 'Type' },
                  { id: 'openness', label: 'Access' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGroupBy(opt.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-all ${
                    groupBy === opt.id ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={onOpenCuratedManager}
                className="text-lapis hover:underline cursor-pointer"
              >
                Manage list ({curatedModels.length})
              </button>
              {selectedTech && (
                <button
                  type="button"
                  onClick={() => setSelectedTech(null)}
                  className="text-ink-muted hover:text-ink cursor-pointer"
                >
                  Clear highlight
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Matrix Table */}
      <div className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[960px]">
            <thead>
              <tr className="border-b border-border-hairline bg-canvas/80">
                <th className="py-3.5 px-5 text-xs font-semibold text-ink sticky left-0 bg-canvas z-10 min-w-[200px]">
                  Architecture
                </th>
                {TECHNIQUES.map((t) => {
                  const isSel = selectedTech === t.id;
                  const isHov = hoveredCol === t.id;
                  const count = curatedModels.filter((m) => m.tech[t.id] > 0).length;
                  const pct = curatedModels.length > 0 ? Math.round((count / curatedModels.length) * 100) : 0;
                  return (
                    <th
                      key={t.id}
                      onMouseEnter={() => setHoveredCol(t.id)}
                      onMouseLeave={() => setHoveredCol(null)}
                      onClick={() => setSelectedTech(isSel ? null : t.id)}
                      className={`py-3 px-2.5 text-center border-l border-border-hairline cursor-pointer select-none transition-colors align-bottom ${
                        isSel
                          ? 'bg-lapis-soft text-lapis'
                          : isHov
                          ? 'bg-surface-muted/80 text-ink'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-snug">{t.short}</div>
                      <div className="mt-2 mx-auto w-14 h-1.5 bg-border-hairline rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: isSel ? 'var(--color-lapis)' : 'var(--color-ink-secondary)',
                          }}
                        />
                      </div>
                      <div className="font-mono text-[10px] text-ink-muted tabular-nums mt-1">
                        {count}/{curatedModels.length}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {orderedModels.map((m) => {
                const fam = FAMILIES[m.family];
                const wc = WEIGHT_CLASSES.find((w) => w.id === m.weightClass);
                const rowDimmed = selectedTech !== null && m.tech[selectedTech] === 0;
                const isPeerFocus = m.id === peerTarget?.id;
                const op = getModelOpenness(m);
                const at = getModelArchType(m);
                return (
                  <tr
                    key={m.id}
                    onClick={() => setPeerTargetId(m.id)}
                    className={`transition-opacity cursor-pointer ${
                      rowDimmed ? 'opacity-30' : 'hover:bg-canvas/75'
                    } ${isPeerFocus ? 'bg-lapis-soft/35' : ''}`}
                  >
                    <td className="py-3 px-5 sticky left-0 bg-inherit z-10 border-r border-border-hairline">
                      <div className="text-xs font-semibold text-ink">{m.shortName}</div>
                      <div className="font-mono text-[10px] text-ink-muted tabular-nums mt-0.5">
                        {op === 'closed-api' || m.totalB <= 0
                          ? `API · ${OPENNESS_LABELS[op]}`
                          : `${m.totalB >= 1000 ? `${(m.totalB / 1000).toFixed(1)}T` : `${m.totalB}B`} · A${m.activeB}B · ${ARCH_TYPE_LABELS[at]} · ${OPENNESS_LABELS[op]}`}
                      </div>
                      <div className="text-[10px] text-ink-muted">{wc?.label}</div>
                    </td>
                    {TECHNIQUES.map((t) => {
                      const val = m.tech[t.id];
                      const note = m.techNotes[t.id];
                      const isColActive = selectedTech === t.id || hoveredCol === t.id;
                      return (
                        <td
                          key={t.id}
                          onMouseEnter={() => setHoveredCol(t.id)}
                          onMouseLeave={() => setHoveredCol(null)}
                          className={`py-2.5 px-2 text-center border-l border-border-hairline/70 transition-colors ${
                            isColActive ? 'bg-lapis-soft/40' : ''
                          }`}
                        >
                          {val === 2 ? (
                            <div className="inline-flex flex-col items-center">
                              <span
                                className="w-6 h-6 rounded-md inline-flex items-center justify-center text-xs font-bold"
                                style={{
                                  backgroundColor: fam.softBg,
                                  color: fam.ink,
                                  border: `1px solid ${fam.border}`,
                                }}
                                aria-label="Full adoption"
                              >
                                ✓
                              </span>
                              {note && (
                                <span
                                  className="font-mono text-[9.5px] text-ink-muted mt-1 max-w-[92px] truncate"
                                  title={note}
                                >
                                  {note}
                                </span>
                              )}
                            </div>
                          ) : val === 1 ? (
                            <div className="inline-flex flex-col items-center">
                              <span
                                className="w-6 h-6 rounded-md inline-flex items-center justify-center text-xs font-semibold bg-surface-muted text-ink-secondary border border-border-strong"
                                aria-label="Partial adoption"
                              >
                                ◐
                              </span>
                              {note && (
                                <span
                                  className="font-mono text-[9.5px] text-ink-muted mt-1 max-w-[92px] truncate"
                                  title={note}
                                >
                                  {note}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-border-strong font-mono text-xs" aria-label="Not used">
                              —
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 border-t border-border-hairline bg-canvas/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span>Legend: ✓ Full architectural adoption · ◐ Partial or sibling-variant adoption · — Not used</span>
          <span>Click any row to inspect closest architectural peers below</span>
        </div>
      </div>

      {/* Closest Architectural Peer Finder */}
      {peerTarget && (
        <section className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4 pb-3 border-b border-border-hairline">
            <div>
              <h3 className="font-serif text-lg font-medium text-ink inline-flex items-center gap-1.5">
                Closest Architectural Peers to {peerTarget.name}
                <Hint termKey="peer-parity" />
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Weighted overlap across the 8 core innovations, breaking ties by matching weight class.
              </p>
            </div>
            <select
              aria-label="Select model for peer lookup"
              value={peerTarget.id}
              onChange={(e) => setPeerTargetId(e.target.value)}
              className="bg-canvas border border-border-hairline rounded-lg px-3 py-1.5 text-xs font-medium text-ink focus:border-lapis focus:outline-none"
            >
              {curatedModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {closestPeers.map(({ model, similarity, sameWeightClass }) => {
              const wc = WEIGHT_CLASSES.find((w) => w.id === model.weightClass);
              const op = getModelOpenness(model);
              return (
                <div
                  key={model.id}
                  className="bg-canvas border border-border-hairline rounded-lg p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-ink-muted">
                        {sameWeightClass ? 'Same weight class' : wc?.label}
                      </span>
                      <span className="font-mono text-sm font-semibold text-lapis tabular-nums">
                        {similarity}% overlap
                      </span>
                    </div>
                    <div className="font-serif text-base font-medium text-ink mt-1">{model.name}</div>
                    <div className="font-mono text-[11px] text-ink-muted tabular-nums mt-0.5">
                      {op === 'closed-api' || model.totalB <= 0
                        ? 'Undisclosed weights · API'
                        : `${model.totalB >= 1000 ? `${(model.totalB / 1000).toFixed(1)}T` : `${model.totalB}B`} total · ${model.activeB}B active${model.engramB > 0 ? ` · ${model.engramB}B offload` : ''}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onComparePair(peerTarget.id, model.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-lapis hover:underline cursor-pointer self-start"
                  >
                    Open 2-way diff
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
        </>
      )}
    </div>
  );
};
