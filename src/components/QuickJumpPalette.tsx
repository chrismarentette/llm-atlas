import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Compass, Cpu, GitBranch, Layers, Search, Sparkles, X } from 'lucide-react';
import { ENGINE_CATALOG } from '../data/enginesAndHardware';
import { FAMILY_LINEAGES } from '../data/lineages';
import type { CuratedModel, LiveCatalogPayload } from '../types/atlas';
import {
  buildAtlasHref,
  isPlainLeftClick,
  type AtlasLinkTarget,
} from '../utils/atlasLinks';
import { matchFuzzyQuery, parseSearchQuery } from '../utils/fuzzySearch';
import { getModelDerivation, ORIGIN_SHORT_LABELS } from '../utils/derivation';

interface QuickJumpItem {
  id: string;
  group: 'Views' | 'Models' | 'Lineages & Bases' | 'Engines' | 'Live Catalog';
  title: string;
  subtitle: string;
  target: AtlasLinkTarget;
  searchText: string;
  fields: Record<string, string>;
}

interface QuickJumpPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  curatedModels: CuratedModel[];
  liveData: LiveCatalogPayload | null;
  onNavigate: (target: AtlasLinkTarget) => void;
}

const VIEW_ENTRIES: QuickJumpItem[] = [
  {
    id: 'view-catalog',
    group: 'Views',
    title: 'Master View (Unified Atlas)',
    subtitle: 'Local, Open, and Closed models with origin & provenance filters',
    target: { tab: 'catalog' },
    searchText: 'master view unified catalog atlas local open closed table facet filter origin',
    fields: { type: 'view', tab: 'catalog' },
  },
  {
    id: 'view-map',
    group: 'Views',
    title: 'Architecture Map',
    subtitle: 'Interactive sparsity vs. parameter map with offload toggle',
    target: { tab: 'map' },
    searchText: 'architecture map sparsity chart plot scatter active total params',
    fields: { type: 'view', tab: 'map' },
  },
  {
    id: 'view-compare',
    group: 'Views',
    title: 'Side-by-Side Compare',
    subtitle: '2-way weight-class peer diffs and layer block schematics',
    target: { tab: 'compare' },
    searchText: 'compare diff side-by-side peer weight class presets',
    fields: { type: 'view', tab: 'compare' },
  },
  {
    id: 'view-matrix',
    group: 'Views',
    title: 'Similarity Matrix & Drafters',
    subtitle: 'Trait overlap heatmap and speculative decoding drafters table',
    target: { tab: 'matrix' },
    searchText: 'matrix similarity heatmap traits drafters mtp dspark dflash2 eagle3',
    fields: { type: 'view', tab: 'matrix' },
  },
  {
    id: 'view-lineages',
    group: 'Views',
    title: 'Model Family Lineages',
    subtitle: 'Evolution timelines for Qwen, DeepSeek, Mistral, GLM, and Kimi',
    target: { tab: 'qwen' },
    searchText: 'lineages evolution history qwen deepseek mistral glm kimi generations',
    fields: { type: 'view', tab: 'qwen' },
  },
  {
    id: 'view-top',
    group: 'Views',
    title: 'Live Top Lists',
    subtitle: 'OpenRouter & Hugging Face rankings, pricing, and quant sizing',
    target: { tab: 'top' },
    searchText: 'top lists live openrouter huggingface pricing downloads vram',
    fields: { type: 'view', tab: 'top' },
  },
  {
    id: 'view-engines',
    group: 'Views',
    title: 'Engines & Hardware Index',
    subtitle: '52 local inference runtimes, calibration math, and saved rigs',
    target: { tab: 'engines' },
    searchText: 'engines hardware rigs llamacpp vllm sglang exllama mlx ktransformers',
    fields: { type: 'view', tab: 'engines' },
  },
];

const EXPLORE_HUBS: QuickJumpItem[] = [
  {
    id: 'hub-derived-only',
    group: 'Lineages & Bases',
    title: 'All Derived / Joint / Bundled Models',
    subtitle: 'Filter Master View to models built on other bases or co-pretrained',
    target: { tab: 'catalog', origin: 'derived-any' },
    searchText: 'derived joint bundle cross-maker same-maker base ancestry provenance',
    fields: { type: 'explore', origin: 'derived' },
  },
  {
    id: 'hub-qwen27b',
    group: 'Lineages & Bases',
    title: 'Qwen3.8-27B & Derivatives',
    subtitle: 'Jump to Arete-27B, Terminal-RSI, Signal-3.8, and Qwen3.8-27B builds',
    target: { tab: 'catalog', q: 'qwen3.8-27b' },
    searchText: 'qwen3.8-27b qwen 3.8 27b arete terminal-rsi signal concept thinkingcap swift qwenpi derivative',
    fields: { type: 'base', base: 'qwen3.8-27b', family: 'qwen' },
  },
  {
    id: 'hub-ornith-edge0',
    group: 'Lineages & Bases',
    title: 'Rebranded Qwen Derivatives (Ornith, Edge0)',
    subtitle: 'Explore Ornith and Edge0 / Edge Zero builds derived from Qwen',
    target: { tab: 'catalog', q: 'ornith OR edge0 OR edge-zero' },
    searchText: 'ornith edge0 edge zero rebrand qwen derivative ssd streaming',
    fields: { type: 'base', base: 'qwen', family: 'qwen' },
  },
  {
    id: 'hub-no-closed-no-quant',
    group: 'Lineages & Bases',
    title: 'Open Models (Reject Closed & Quant Repacks)',
    subtitle: 'Example exclusion filter: `-closed -origin:quant-repack`',
    target: { tab: 'catalog', q: '-closed -origin:quant-repack' },
    searchText: 'open local exclude reject closed api quant repack clean',
    fields: { type: 'filter', access: 'local-open' },
  },
];

function groupIcon(group: QuickJumpItem['group']) {
  switch (group) {
    case 'Views':
      return <Compass className="w-3.5 h-3.5 text-lapis shrink-0" aria-hidden="true" />;
    case 'Models':
      return <Layers className="w-3.5 h-3.5 text-good-ink shrink-0" aria-hidden="true" />;
    case 'Lineages & Bases':
      return <GitBranch className="w-3.5 h-3.5 text-info-ink shrink-0" aria-hidden="true" />;
    case 'Engines':
      return <Cpu className="w-3.5 h-3.5 text-ink-secondary shrink-0" aria-hidden="true" />;
    default:
      return <Sparkles className="w-3.5 h-3.5 text-warn-ink shrink-0" aria-hidden="true" />;
  }
}

export const QuickJumpPalette: React.FC<QuickJumpPaletteProps> = ({
  isOpen,
  onClose,
  curatedModels,
  liveData,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const allItems = useMemo<QuickJumpItem[]>(() => {
    const items: QuickJumpItem[] = [...VIEW_ENTRIES, ...EXPLORE_HUBS];

    for (const lin of FAMILY_LINEAGES) {
      items.push({
        id: `lin-${lin.id}`,
        group: 'Lineages & Bases',
        title: `${lin.tabLabel} Lineage`,
        subtitle: lin.heading,
        target: { tab: 'qwen', lineage: lin.id },
        searchText: `${lin.tabLabel} ${lin.heading} ${lin.description} lineage evolution`,
        fields: { type: 'lineage', family: lin.tabLabel },
      });
    }

    for (const m of curatedModels) {
      const deriv = getModelDerivation(m);
      const originLabel = ORIGIN_SHORT_LABELS[deriv.kind];
      items.push({
        id: `model-${m.id}`,
        group: 'Models',
        title: m.name,
        subtitle: `${m.org} · ${m.totalDisplay} · ${originLabel}${deriv.baseModel ? ` (${deriv.baseModel})` : ''}`,
        target: { tab: 'map', model: m.id },
        searchText: `${m.name} ${m.shortName} ${m.org} ${m.familyLabel} ${m.summary} ${originLabel} ${deriv.baseModel ?? ''} ${deriv.baseMaker ?? ''} ${m.tags.join(' ')}`,
        fields: {
          type: 'model',
          family: m.familyLabel,
          origin: `${deriv.kind} ${originLabel}`,
          base: deriv.baseModel ?? '',
          access: m.access ?? (m.totalB <= 0 ? 'closed-api' : 'local-open'),
          org: m.org,
        },
      });
    }

    for (const eng of ENGINE_CATALOG) {
      items.push({
        id: `eng-${eng.id}`,
        group: 'Engines',
        title: eng.name,
        subtitle: `${eng.backends.join(', ')} · ${eng.formats.join(' / ')}`,
        target: { tab: 'engines', q: eng.name, engine: eng.id },
        searchText: `${eng.name} ${eng.repo} ${eng.summary} ${eng.backends.join(' ')} ${eng.formats.join(' ')} ${eng.modelAffinity.join(' ')}`,
        fields: {
          type: 'engine',
          backend: eng.backends.join(' '),
          format: eng.formats.join(' '),
          status: eng.status.join(' '),
          affinity: eng.modelAffinity.join(' '),
        },
      });
    }

    // Add top live catalog items (capped to keep palette instant)
    const liveSeen = new Set<string>();
    for (const o of (liveData?.openrouterModels ?? []).slice(0, 60)) {
      if (liveSeen.has(o.id)) continue;
      liveSeen.add(o.id);
      items.push({
        id: `live-or-${o.id}`,
        group: 'Live Catalog',
        title: o.name,
        subtitle: `OpenRouter · ${o.family}${o.baseModelHint ? ` · Base: ${o.baseModelHint}` : ''}`,
        target: { tab: 'top', q: o.id },
        searchText: `${o.id} ${o.name} ${o.family} ${o.provider} ${o.baseModelHint ?? ''} openrouter`,
        fields: {
          type: 'live',
          family: o.family,
          base: o.baseModelHint ?? '',
          source: 'openrouter',
        },
      });
    }
    for (const h of (liveData?.huggingfaceModels ?? []).slice(0, 60)) {
      if (liveSeen.has(h.id)) continue;
      liveSeen.add(h.id);
      items.push({
        id: `live-hf-${h.id}`,
        group: 'Live Catalog',
        title: h.id,
        subtitle: `Hugging Face · ${h.family}${h.baseModelId ? ` · Base: ${h.baseModelId}` : ''}`,
        target: { tab: 'top', q: h.id },
        searchText: `${h.id} ${h.name} ${h.family} ${h.author} ${h.formats.join(' ')} ${h.baseModelId ?? ''} huggingface`,
        fields: {
          type: 'live',
          family: h.family,
          base: h.baseModelId ?? '',
          format: h.formats.join(' '),
          source: 'huggingface',
        },
      });
    }

    return items;
  }, [curatedModels, liveData]);

  const results = useMemo(() => {
    const parsed = parseSearchQuery(query);
    if (parsed.isEmpty) {
      return [
        ...VIEW_ENTRIES,
        ...EXPLORE_HUBS,
        ...allItems.filter((i) => i.group === 'Models').slice(0, 6),
        ...allItems.filter((i) => i.group === 'Engines').slice(0, 4),
      ];
    }
    const hits: Array<{ item: QuickJumpItem; score: number }> = [];
    for (const item of allItems) {
      const m = matchFuzzyQuery(parsed, { text: item.searchText, fields: item.fields });
      if (m.matched) hits.push({ item, score: m.score });
    }
    hits.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
    return hits.slice(0, 28).map((h) => h.item);
  }, [allItems, query]);

  if (!isOpen) return null;

  const grouped = new Map<QuickJumpItem['group'], QuickJumpItem[]>();
  for (const r of results) {
    const arr = grouped.get(r.group) ?? [];
    arr.push(r);
    grouped.set(r.group, arr);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 sm:pt-[12vh] px-4 bg-scrim backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick jump across atlas"
    >
      <div
        className="w-full max-w-2xl bg-surface border border-border-strong rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[78vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border-hairline bg-canvas/70">
          <Search className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump anywhere — fuzzy, -exclude, OR, field:val (e.g. qwen -closed, ktransfrm)"
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="p-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto p-2 space-y-3">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-muted space-y-2">
              <div>No matches for <span className="font-mono text-ink">{query}</span></div>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="underline hover:text-ink cursor-pointer"
              >
                Clear search
              </button>
            </div>
          ) : (
            Array.from(grouped.entries()).map(([group, items]) => (
              <div key={group}>
                <div className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
                  {group}
                </div>
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const href = buildAtlasHref(item.target);
                    return (
                      <li key={item.id}>
                        <a
                          href={href}
                          onClick={(e) => {
                            if (isPlainLeftClick(e)) {
                              e.preventDefault();
                              onNavigate(item.target);
                              onClose();
                            }
                          }}
                          className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg hover:bg-canvas border border-transparent hover:border-border-hairline transition-colors group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {groupIcon(item.group)}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-ink truncate group-hover:text-lapis">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-ink-muted truncate">{item.subtitle}</div>
                            </div>
                          </div>
                          <ArrowRight
                            className="w-3.5 h-3.5 text-ink-muted group-hover:text-lapis shrink-0"
                            aria-hidden="true"
                          />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-border-hairline bg-canvas/60 text-[10.5px] text-ink-muted flex flex-wrap items-center justify-between gap-2">
          <span>Every item is a real hyperlink — Cmd/Ctrl-click or right-click to open/copy URL.</span>
          <span className="font-mono">Esc to close · ⌘K / /</span>
        </div>
      </div>
    </div>
  );
};
