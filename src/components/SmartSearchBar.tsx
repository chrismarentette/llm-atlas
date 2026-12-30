import React, { useMemo, useState } from 'react';
import { HelpCircle, Search, X } from 'lucide-react';
import {
  appendTokenToQuery,
  parseSearchQuery,
  removeTokenFromQuery,
} from '../utils/fuzzySearch';

export interface QuickFilterChip {
  label: string;
  token: string;
  tone?: 'include' | 'exclude';
}

interface SmartSearchBarProps {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  ariaLabel?: string;
  quickChips?: QuickFilterChip[];
  syntaxExamples?: string[];
  className?: string;
}

export const SmartSearchBar: React.FC<SmartSearchBarProps> = ({
  value,
  onChange,
  placeholder,
  ariaLabel = 'Fuzzy and exclusion search',
  quickChips = [],
  syntaxExamples = ['qwen -closed', 'deepsek (fuzzy)', 'origin:derived', '-quant', 'qwen OR mistral'],
  className = '',
}) => {
  const [showHelp, setShowHelp] = useState(false);
  const parsed = useMemo(() => parseSearchQuery(value), [value]);

  const hasActiveTokens = parsed.includes.length > 0 || parsed.excludes.length > 0;

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label={ariaLabel}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="w-full bg-canvas border border-border-hairline rounded-lg pl-8 pr-8 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-lapis focus:outline-none"
          />
          {value && (
            <button
              type="button"
              onClick={() => onChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowHelp((s) => !s)}
          aria-expanded={showHelp}
          aria-label="Search syntax help"
          title="Fuzzy, exclusion (-term), OR, and field:value search tips"
          className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer shrink-0 ${
            showHelp
              ? 'bg-lapis-soft border-lapis/40 text-lapis'
              : 'bg-canvas border-border-hairline text-ink-muted hover:text-ink'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Active parsed tokens (includes & NOT exclusions) */}
      {hasActiveTokens && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]" aria-label="Active search terms">
          {parsed.orGroups.map((group, gIdx) => (
            <React.Fragment key={`grp-${gIdx}`}>
              {gIdx > 0 && <span className="font-mono text-ink-muted px-0.5">OR</span>}
              {group.map((tok, tIdx) => (
                <button
                  key={`inc-${gIdx}-${tIdx}-${tok.raw}`}
                  type="button"
                  onClick={() => onChange(removeTokenFromQuery(value, tok.raw))}
                  title={`Remove filter "${tok.raw}"`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-lapis-soft text-lapis border-lapis/25 hover:border-lapis/60 font-mono cursor-pointer transition-colors"
                >
                  <span>{tok.raw}</span>
                  <X className="w-2.5 h-2.5" aria-hidden="true" />
                </button>
              ))}
            </React.Fragment>
          ))}
          {parsed.excludes.map((tok, eIdx) => (
            <button
              key={`exc-${eIdx}-${tok.raw}`}
              type="button"
              onClick={() => onChange(removeTokenFromQuery(value, tok.raw))}
              title={`Stop excluding "${tok.value}"`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-warn-bg text-warn-ink-strong border-warn-border hover:border-warn-ink font-mono cursor-pointer transition-colors"
            >
              <span className="text-[9.5px] uppercase tracking-wide opacity-80">NOT</span>
              <span>{tok.field ? `${tok.field}:${tok.value}` : tok.value}</span>
              <X className="w-2.5 h-2.5" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {/* Optional 1-click quick explore / reject chips */}
      {quickChips.length > 0 && !showHelp && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
          <span className="text-ink-muted">Quick:</span>
          {quickChips.map((chip) => {
            const active = new RegExp(`(^|\\s)${chip.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`, 'i').test(
              value.trim()
            );
            return (
              <button
                key={chip.token}
                type="button"
                onClick={() =>
                  onChange(
                    active ? removeTokenFromQuery(value, chip.token) : appendTokenToQuery(value, chip.token)
                  )
                }
                className={`px-1.5 py-0.5 rounded border font-mono transition-colors cursor-pointer ${
                  active
                    ? chip.tone === 'exclude'
                      ? 'bg-warn-bg text-warn-ink-strong border-warn-border'
                      : 'bg-lapis-soft text-lapis border-lapis/40'
                    : 'bg-canvas border-border-hairline text-ink-secondary hover:border-border-strong hover:text-ink'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Compact inline syntax legend */}
      {showHelp && (
        <div className="rounded-lg border border-border-hairline bg-canvas px-3 py-2 text-[11px] text-ink-secondary space-y-1.5">
          <div>
            <strong className="text-ink">Fuzzy + Exclusion Search:</strong> Tolerates typos (e.g.{' '}
            <code className="font-mono text-ink">deepsek</code>, <code className="font-mono text-ink">ornth</code>).
            Prefix any word or <code className="font-mono text-ink">field:value</code> with{' '}
            <code className="font-mono text-ink">-</code> or <code className="font-mono text-ink">!</code> to reject it.
            Use <code className="font-mono text-ink">OR</code> for alternatives and quotes for exact phrases.
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-ink-muted">Try:</span>
            {syntaxExamples.map((ex) => {
              const cleanEx = ex.replace(/\s*\([^)]*\)$/, '');
              return (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    onChange(cleanEx);
                    setShowHelp(false);
                  }}
                  className="px-1.5 py-0.5 rounded border border-border-hairline bg-surface font-mono text-[10.5px] text-lapis hover:border-lapis/50 cursor-pointer"
                >
                  {ex}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
