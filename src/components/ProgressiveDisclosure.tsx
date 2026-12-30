import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ChevronDown, Info, SlidersHorizontal, X } from 'lucide-react';
import { GLOSSARY, type GlossaryKey } from '../data/glossary';

const STORAGE_KEY = 'llm-atlas-progressive-v1';

interface ProgressiveState {
  expertMode: boolean;
  setExpertMode: (value: boolean) => void;
  toggleExpertMode: () => void;
  sections: Record<string, boolean>;
  isSectionOpen: (id: string, defaultOpen?: boolean) => boolean;
  toggleSection: (id: string, defaultOpen?: boolean) => void;
  resetDisclosure: () => void;
}

const ProgressiveContext = createContext<ProgressiveState | null>(null);

function loadStored(): { expertMode: boolean; sections: Record<string, boolean> } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { expertMode: false, sections: {} };
    const parsed = JSON.parse(raw) as { expertMode?: unknown; sections?: unknown };
    const sections: Record<string, boolean> = {};
    if (parsed.sections && typeof parsed.sections === 'object') {
      for (const [key, value] of Object.entries(parsed.sections as Record<string, unknown>)) {
        if (typeof value === 'boolean') sections[key] = value;
      }
    }
    return { expertMode: parsed.expertMode === true, sections };
  } catch {
    return { expertMode: false, sections: {} };
  }
}

export const ProgressiveProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(loadStored, []);
  const [expertMode, setExpertMode] = useState<boolean>(initial.expertMode);
  const [sections, setSections] = useState<Record<string, boolean>>(initial.sections);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ expertMode, sections }));
    } catch {
      // ignore storage errors
    }
  }, [expertMode, sections]);

  const isSectionOpen = useCallback(
    (id: string, defaultOpen = true) => sections[id] ?? defaultOpen,
    [sections]
  );

  const toggleSection = useCallback((id: string, defaultOpen = true) => {
    setSections((prev) => {
      const current = prev[id] ?? defaultOpen;
      return { ...prev, [id]: !current };
    });
  }, []);

  const value = useMemo<ProgressiveState>(
    () => ({
      expertMode,
      setExpertMode,
      toggleExpertMode: () => setExpertMode((v) => !v),
      sections,
      isSectionOpen,
      toggleSection,
      resetDisclosure: () => {
        setExpertMode(false);
        setSections({});
      },
    }),
    [expertMode, sections, isSectionOpen, toggleSection]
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

/** Header toggle: "Show all technical fields" persisted in localStorage. */
export const ExpertToggle: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { expertMode, toggleExpertMode } = useProgressive();
  return (
    <button
      type="button"
      onClick={toggleExpertMode}
      aria-pressed={expertMode}
      title="Show every technical field and expand all 'More detail' sections"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
        expertMode
          ? 'bg-lapis text-white border-lapis'
          : 'bg-surface text-ink-secondary border-border-hairline hover:border-border-strong hover:text-ink'
      }`}
    >
      <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
      {compact ? 'Expert' : 'Show all technical fields'}
      {!compact && <span className="opacity-70">({expertMode ? 'on' : 'off'})</span>}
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

/** Expandable "More detail" panel; collapsed by default, forced open in expert mode. */
export const MoreDetail: React.FC<{
  id: string;
  label?: string;
  children: React.ReactNode;
  className?: string;
}> = ({ id, label = 'More detail', children, className = '' }) => {
  const { expertMode, isSectionOpen, toggleSection } = useProgressive();
  const open = expertMode || isSectionOpen(id, false);

  if (expertMode) {
    return (
      <div className={`pt-3 border-t border-border-hairline ${className}`}>
        <div className="text-[11px] font-medium text-ink-muted mb-2">Technical detail</div>
        {children}
      </div>
    );
  }

  return (
    <div className={`pt-3 border-t border-border-hairline ${className}`}>
      <button
        type="button"
        onClick={() => toggleSection(id, false)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-lapis hover:underline cursor-pointer"
      >
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
        {open ? 'Hide detail' : label}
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

/** Light "start here" learning path for newcomers on the Overview tab. */
export const StartHere: React.FC<{ onNavigate: (tab: 'map' | 'compare' | 'top' | 'qwen' | 'engines') => void }> = ({
  onNavigate,
}) => {
  const { isSectionOpen, toggleSection } = useProgressive();
  const open = isSectionOpen('start-here', true);
  const steps: Array<{ title: string; body: string; action: string; tab: 'map' | 'compare' | 'top' | 'qwen' | 'engines' }> = [
    {
      title: '1 · Read one model card',
      body: 'Pick a point on the map. The plain-English line says what kind of model it is; hover the dotted terms for jargon.',
      action: 'Stay on map',
      tab: 'map',
    },
    {
      title: '2 · Compare a matched pair',
      body: 'Compare two models in the same weight class to see where active compute and memory really differ.',
      action: 'Open Compare',
      tab: 'compare',
    },
    {
      title: '3 · Check what fits your machine',
      body: 'Use the Engines tab to pick a quant, context size, and hardware to see rough VRAM and speed.',
      action: 'Open Engines',
      tab: 'engines',
    },
    {
      title: '4 · Follow how a family evolved',
      body: 'Lineages show the short “why” behind each generation — what changed and why it mattered.',
      action: 'Open Lineages',
      tab: 'qwen',
    },
  ];

  return (
    <section className="bg-surface border border-border-hairline rounded-xl">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div>
          <h2 className="font-serif text-base font-medium text-ink">New here? Start with these four steps</h2>
          <p className="text-[11px] text-ink-muted mt-0.5">
            Simple by default — turn on “Show all technical fields” in the header any time for the full depth.
          </p>
        </div>
        <button
          type="button"
          onClick={() => toggleSection('start-here', true)}
          aria-expanded={open}
          className="text-xs text-ink-muted hover:text-ink cursor-pointer whitespace-nowrap"
        >
          {open ? 'Hide' : 'Show'}
        </button>
      </div>
      {open && (
        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 px-4 pb-4">
          {steps.map((s) => (
            <li key={s.title} className="bg-canvas border border-border-hairline rounded-lg p-3">
              <div className="text-xs font-semibold text-ink">{s.title}</div>
              <p className="text-[11px] text-ink-secondary leading-relaxed mt-1">{s.body}</p>
              {s.tab !== 'map' && (
                <button
                  type="button"
                  onClick={() => onNavigate(s.tab)}
                  className="mt-2 text-[11px] font-medium text-lapis hover:underline cursor-pointer"
                >
                  {s.action} →
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
};
