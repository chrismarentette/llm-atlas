import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { FAMILY_LINEAGES, type FamilyLineage } from '../data/lineages';
import { GlossaryTrigger, Hint, MoreDetail } from './ProgressiveDisclosure';

interface LineagesViewProps {
  onOpenCompare: (modelId: string) => void;
}

export const LineagesView: React.FC<LineagesViewProps> = ({ onOpenCompare }) => {
  const [selectedFamily, setSelectedFamily] = useState<FamilyLineage['id']>('qwen');
  const lineage = FAMILY_LINEAGES.find((f) => f.id === selectedFamily) ?? FAMILY_LINEAGES[0];

  return (
    <div className="space-y-6">
      {/* Family Switcher */}
      <div
        className="flex flex-wrap items-center gap-1.5 border-b border-border-hairline pb-3"
        role="tablist"
        aria-label="Model family lineages"
      >
        {FAMILY_LINEAGES.map((fam) => {
          const active = fam.id === lineage.id;
          return (
            <button
              key={fam.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedFamily(fam.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-ink text-ink-contrast font-semibold'
                  : 'bg-surface border border-border-hairline text-ink-secondary hover:text-ink'
              }`}
            >
              {fam.tabLabel}
            </button>
          );
        })}
      </div>

      {/* Lineage Intro Card */}
      <div className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <div className="text-xs text-ink-muted mb-1">{lineage.kicker}</div>
          <h2 className="font-serif text-2xl sm:text-3xl font-medium text-ink tracking-tight">
            {lineage.heading}
          </h2>
          <p className="text-sm text-ink-secondary leading-relaxed mt-2">{lineage.description}</p>
          <p className="text-[11px] text-ink-secondary leading-relaxed mt-2 bg-canvas border border-border-hairline rounded-lg px-3 py-2">
            <span className="font-semibold text-ink">Why follow a lineage: </span>
            Each stage keeps most of the previous design and changes one or two big levers — usually memory, attention,
            or drafting. Reading left to right shows which lever changed and what it bought.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenCompare(lineage.featuredCompareId)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-lapis text-white text-xs font-medium hover:bg-lapis-hover transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {lineage.featuredCompareLabel}
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Stage Editorial Timeline Grid */}
      <div
        className={`grid grid-cols-1 md:grid-cols-2 ${
          lineage.stages.length >= 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'
        } gap-5`}
      >
        {lineage.stages.map((s) => (
          <article
            key={`${lineage.id}-${s.stage}`}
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

              <div className="py-1.5 px-2.5 rounded-md bg-canvas border border-border-hairline text-xs font-mono text-ink">
                {s.delta}
              </div>

              {s.plain && (
                <p className="text-xs text-ink leading-relaxed">
                  <span className="font-semibold">In plain English: </span>
                  {s.plain}
                </p>
              )}

              <MoreDetail id={`lineage-${lineage.id}-${s.stage}-detail`} label="More detail: blocks & changes">
                <div>
                  <div className="text-[10px] text-ink-muted mb-1.5 flex items-center gap-1">
                    Architectural block sketch
                    <Hint termKey="moe" />
                  </div>
                  <div className="flex items-center gap-1" aria-label={`Layer pattern for ${s.title}`}>
                    {s.blocks.map((blk, i) => (
                      <div
                        key={`${lineage.id}-${s.stage}-blk-${i}`}
                        className="h-7 rounded flex items-center justify-center font-mono text-[10px] font-medium text-white px-1 text-center truncate"
                        style={{ flex: blk.flex, backgroundColor: blk.color }}
                      >
                        {blk.label}
                      </div>
                    ))}
                  </div>
                </div>
                <ul className="space-y-2 mt-3">
                  {s.bullets.map((bullet) => (
                    <li key={bullet} className="text-xs text-ink-secondary leading-relaxed flex items-start gap-2">
                      <span className="text-ink-muted shrink-0 select-none" aria-hidden="true">
                        –
                      </span>
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </MoreDetail>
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
            Subsystem Deltas Across {lineage.tabLabel} Generations
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Rows track individual design levers across generations — scan for the row that changed when a{' '}
            <GlossaryTrigger termKey="moe">MoE</GlossaryTrigger> or{' '}
            <GlossaryTrigger termKey="kv-cache">KV cache</GlossaryTrigger> leap appears.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-border-hairline bg-canvas/70 text-[11px] font-semibold text-ink-muted">
                <th className="py-3 px-5">Subsystem</th>
                {lineage.tableHeaders.map((hdr, idx) => (
                  <th
                    key={hdr}
                    className={`py-3 px-4 ${
                      idx === lineage.tableHeaders.length - 1 ? 'text-lapis px-5' : ''
                    }`}
                  >
                    {hdr}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline text-xs text-ink-secondary">
              {lineage.tableRows.map((row) => (
                <tr key={row.subsystem}>
                  <td className="py-3.5 px-5 font-semibold text-ink whitespace-nowrap">
                    {row.subsystem}
                  </td>
                  {row.cells.map((cell, idx) => (
                    <td
                      key={`${row.subsystem}-${idx}`}
                      className={`py-3.5 px-4 ${
                        idx === row.cells.length - 1
                          ? 'text-lapis font-medium px-5'
                          : idx === row.cells.length - 2
                          ? 'text-ink'
                          : ''
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
