import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, HelpCircle, Info, SlidersHorizontal, X } from 'lucide-react';
import { GLOSSARY, type GlossaryKey } from '../data/glossary';

const STORAGE_KEY = 'llm-atlas-progressive-v1';

interface ProgressiveState {
  showAllDetails: boolean;
  /** @deprecated Alias of showAllDetails for compatibility */
  expertMode: boolean;
  setShowAllDetails: (value: boolean) => void;
  toggleShowAllDetails: () => void;
  sections: Record<string, boolean>;
  isSectionOpen: (id: string, defaultOpen?: boolean) => boolean;
  toggleSection: (id: string, defaultOpen?: boolean) => void;
  resetDisclosure: () => void;
}

const ProgressiveContext = createContext<ProgressiveState | null>(null);

function loadStored(): { showAllDetails: boolean; sections: Record<string, boolean> } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { showAllDetails: false, sections: {} };
    const parsed = JSON.parse(raw) as {
      showAllDetails?: unknown;
      expertMode?: unknown;
      sections?: unknown;
    };
    const sections: Record<string, boolean> = {};
    if (parsed.sections && typeof parsed.sections === 'object') {
      for (const [key, value] of Object.entries(parsed.sections as Record<string, unknown>)) {
        if (typeof value === 'boolean') sections[key] = value;
      }
    }
    return {
      showAllDetails: parsed.showAllDetails === true || parsed.expertMode === true,
      sections,
    };
  } catch {
    return { showAllDetails: false, sections: {} };
  }
}

export const ProgressiveProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(loadStored, []);
  const [showAllDetails, setShowAllDetailsState] = useState<boolean>(initial.showAllDetails);
  const [sections, setSections] = useState<Record<string, boolean>>(initial.sections);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ showAllDetails, sections }));
    } catch {
      // ignore storage errors
    }
  }, [showAllDetails, sections]);

  const setShowAllDetails = useCallback((value: boolean) => {
    setShowAllDetailsState(value);
    // Clear individual overrides so toggling Show all details cleanly expands or restores defaults everywhere.
    setSections({});
  }, []);

  const toggleShowAllDetails = useCallback(() => {
    setShowAllDetailsState((prev) => !prev);
    setSections({});
  }, []);

  const isSectionOpen = useCallback(
    (id: string, defaultOpen = true) => {
      if (id in sections) return sections[id];
      return showAllDetails ? true : defaultOpen;
    },
    [sections, showAllDetails]
  );

  const toggleSection = useCallback(
    (id: string, defaultOpen = true) => {
      setSections((prev) => {
        const current = id in prev ? prev[id] : showAllDetails ? true : defaultOpen;
        return { ...prev, [id]: !current };
      });
    },
    [showAllDetails]
  );

  const value = useMemo<ProgressiveState>(
    () => ({
      showAllDetails,
      expertMode: showAllDetails,
      setShowAllDetails,
      toggleShowAllDetails,
      sections,
      isSectionOpen,
      toggleSection,
      resetDisclosure: () => {
        setShowAllDetailsState(false);
        setSections({});
      },
    }),
    [showAllDetails, setShowAllDetails, toggleShowAllDetails, sections, isSectionOpen, toggleSection]
  );

  return <ProgressiveContext.Provider value={value}>{children}</ProgressiveContext.Provider>;
};

export function useProgressive(): ProgressiveState {
  const ctx = useContext(ProgressiveContext);
  if (!ctx) {
    throw new Error('useProgressive must be used inside ProgressiveProvider');
  }
  return ctx;
}

/** Header toggle: "Show all details" expands extra sections and cards, persisted in localStorage. */
export const ExpertToggle: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { showAllDetails, toggleShowAllDetails } = useProgressive();
  return (
    <button
      type="button"
      onClick={toggleShowAllDetails}
      aria-pressed={showAllDetails}
      title={
        showAllDetails
          ? 'Return to compact view with secondary sections collapsed'
          : 'Expand all extra cards, formulas, and detail sections'
      }
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
        showAllDetails
          ? 'bg-lapis text-white border-lapis'
          : 'bg-surface text-ink-secondary border-border-hairline hover:border-border-strong hover:text-ink'
      }`}
    >
      <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
      {compact ? (showAllDetails ? 'All open' : 'Details') : showAllDetails ? 'Hide extra details' : 'Show all details'}
    </button>
  );
};

interface GlossaryTriggerProps {
  termKey: GlossaryKey;
  children?: React.ReactNode;
  className?: string;
  trigger?: 'text' | 'icon';
}

/** Inline plain-language hint (what it is / why it matters / trade-off). */
export const GlossaryTrigger: React.FC<GlossaryTriggerProps> = ({
  termKey,
  children,
  className = '',
  trigger = 'text',
}) => {
  const entry = GLOSSARY[termKey];
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span ref={ref} className={`relative inline-flex items-center ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`What is ${entry.term}?`}
        title={entry.short}
        className={
          trigger === 'icon'
            ? 'inline-flex items-center justify-center rounded-full p-0.5 text-ink-muted hover:text-lapis cursor-pointer align-middle'
            : 'inline-flex items-center gap-1 underline decoration-dotted decoration-ink-muted/70 underline-offset-2 hover:text-lapis cursor-pointer text-left'
        }
      >
        {trigger === 'icon' ? <Info className="w-3.5 h-3.5" aria-hidden="true" /> : children ?? entry.term}
      </button>
      {open && (
        <span
          role="dialog"
          aria-label={`${entry.term} explanation`}
          className="absolute z-50 left-0 top-full mt-2 w-72 max-w-[85vw] rounded-xl border border-border-strong bg-surface p-3.5 shadow-xl text-left font-sans font-normal normal-case tracking-normal whitespace-normal"
        >
          <span className="flex items-start justify-between gap-2">
            <span className="block font-serif text-sm font-semibold text-ink leading-tight">
              {entry.term}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close hint"
              className="text-ink-muted hover:text-ink cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </span>
          <span className="mt-2 block space-y-1.5 text-[11px] leading-relaxed">
            <span className="block text-ink-secondary">
              <strong className="text-ink font-semibold">What it is:</strong> {entry.what}
            </span>
            <span className="block text-ink-secondary">
              <strong className="text-ink font-semibold">Why it matters:</strong> {entry.why}
            </span>
            <span className="block text-ink-secondary">
              <strong className="text-ink font-semibold">Trade-off:</strong> {entry.tradeoff}
            </span>
          </span>
        </span>
      )}
    </span>
  );
};

export const Hint: React.FC<{ termKey: GlossaryKey; className?: string }> = ({ termKey, className }) => (
  <GlossaryTrigger termKey={termKey} trigger="icon" className={className} />
);

/** Expandable "More detail" panel; collapsed by default, opens with "Show all details", always individually collapsible. */
export const MoreDetail: React.FC<{
  id: string;
  label?: string;
  hideLabel?: string;
  children: React.ReactNode;
  className?: string;
  borderless?: boolean;
}> = ({ id, label = 'More detail', hideLabel = 'Hide detail', children, className = '', borderless = false }) => {
  const { isSectionOpen, toggleSection } = useProgressive();
  const open = isSectionOpen(id, false);

  return (
    <div className={`${borderless ? '' : 'pt-3 border-t border-border-hairline'} ${className}`}>
      <button
        type="button"
        onClick={() => toggleSection(id, false)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-lapis hover:underline cursor-pointer"
      >
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform shrink-0 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
        {open ? hideLabel : label}
      </button>
      {open && <div className="mt-3">{children}</div>}
    </div>
  );
};

/** Compact chevron toggle for collapsing an entire section, persisted by id. */
export const CollapseButton: React.FC<{ id: string; label: string; defaultOpen?: boolean }> = ({
  id,
  label,
  defaultOpen = true,
}) => {
  const { isSectionOpen, toggleSection } = useProgressive();
  const open = isSectionOpen(id, defaultOpen);
  return (
    <button
      type="button"
      onClick={() => toggleSection(id, defaultOpen)}
      aria-expanded={open}
      aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`}
      title={`${open ? 'Collapse' : 'Expand'} ${label}`}
      className="inline-flex items-center justify-center p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
    >
      <ChevronDown
        className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
        aria-hidden="true"
      />
    </button>
  );
};

/** Hook helper for section bodies: returns current open state. */
export function useSectionOpen(id: string, defaultOpen = true): boolean {
  const { isSectionOpen } = useProgressive();
  return isSectionOpen(id, defaultOpen);
}

/** Short caption explaining why a preset, pair, or peer group is being compared. */
export const WhyCompared: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <p
    className={`text-[11px] text-ink-secondary bg-canvas border border-border-hairline rounded-lg px-3 py-2 leading-relaxed ${className}`}
  >
    <span className="font-semibold text-ink">Why these are compared: </span>
    {children}
  </p>
);

/** Compact header "New here?" button opening a dismissible 4-step walkthrough & tips dialog. */
export const StartHereButton: React.FC<{
  onNavigate: (tab: 'map' | 'compare' | 'top' | 'qwen' | 'engines' | 'catalog') => void;
}> = ({ onNavigate }) => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const steps: Array<{
    title: string;
    body: string;
    action: string;
    tab: 'catalog' | 'map' | 'compare' | 'top' | 'qwen' | 'engines';
  }> = [
    {
      title: '1 · Browse & filter the Master View',
      body: 'Start in Master View to search local, open-weight, and closed models side by side. Click column headers to sort, and check Origin badges to spot derivatives.',
      action: 'Open Master View',
      tab: 'catalog',
    },
    {
      title: '2 · Read one model card on the Map',
      body: 'Pick any point on the Architecture Map to see total vs. active compute and plain-English takeaways. Click dotted terms for quick jargon hints.',
      action: 'Open Architecture Map',
      tab: 'map',
    },
    {
      title: '3 · Compare a matched pair',
      body: 'Compare two models in the same weight class to see where active compute, offload, and memory budgets really differ.',
      action: 'Open Compare',
      tab: 'compare',
    },
    {
      title: '4 · Check what fits your machine',
      body: 'Use Engines to pick a quant, context length, and hardware rig for rough VRAM and tok/s estimates, or open Lineages to follow family evolution.',
      action: 'Open Engines',
      tab: 'engines',
    },
  ];

  const jump = (tab: 'catalog' | 'map' | 'compare' | 'top' | 'qwen' | 'engines') => {
    onNavigate(tab);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-full border border-border-hairline bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:border-border-strong hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
      >
        <HelpCircle className="w-3 h-3" aria-hidden="true" />
        New here?
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 sm:pt-24 pb-8 px-4 bg-scrim backdrop-blur-[2px] overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="How to use Inference and Model Atlas"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-surface border border-border-strong rounded-2xl shadow-2xl overflow-hidden my-auto sm:my-0 max-h-[calc(100vh-7.5rem)] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-border-hairline">
              <div>
                <h2 className="font-serif text-xl font-medium text-ink">
                  New here? Start with these four steps
                </h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Compact by default — use any expand arrow to open a section, or click “Show all details” in the header.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close help dialog"
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <ol className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {steps.map((s) => (
                  <li key={s.title} className="bg-canvas border border-border-hairline rounded-xl p-3.5">
                    <div className="text-xs font-semibold text-ink">{s.title}</div>
                    <p className="text-[11px] text-ink-secondary leading-relaxed mt-1">{s.body}</p>
                    <button
                      type="button"
                      onClick={() => jump(s.tab)}
                      className="mt-2 text-[11px] font-medium text-lapis hover:underline cursor-pointer"
                    >
                      {s.action} →
                    </button>
                  </li>
                ))}
              </ol>

              <div className="bg-canvas border border-border-hairline rounded-xl px-4 py-3 text-[11px] text-ink-secondary space-y-1.5">
                <div className="font-semibold text-ink">Quick interface tips</div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 list-disc list-inside">
                  <li>
                    <strong className="text-ink">Smart search:</strong> try typos or dotless versions (
                    <code className="font-mono text-ink">deepseek 41</code>), reject with{' '}
                    <code className="font-mono text-ink">-closed</code>, or use{' '}
                    <code className="font-mono text-ink">OR</code>.
                  </li>
                  <li>
                    <strong className="text-ink">Quick jump:</strong> press{' '}
                    <code className="font-mono text-ink">⌘K</code> / <code className="font-mono text-ink">/</code> to
                    jump straight to any model, engine, or lineage.
                  </li>
                  <li>
                    <strong className="text-ink">Real links:</strong> tabs, families, base models, and engines are
                    hash links (Back/Forward and new-tab click work).
                  </li>
                  <li>
                    <strong className="text-ink">Sortable tables:</strong> click column headers in Master View, Top
                    Lists, Weight-Class Groups, or Engines to reorder.
                  </li>
                </ul>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-border-hairline bg-canvas/60 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => jump('qwen')}
                className="text-xs font-medium text-lapis hover:underline cursor-pointer"
              >
                Explore Family Lineages →
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3.5 py-1.5 rounded-lg bg-ink text-ink-contrast text-xs font-medium hover:bg-ink-hover transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
