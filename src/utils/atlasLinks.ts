import type React from 'react';
import type { AtlasTab } from '../types/atlas';

export type LineageFamilyId = 'qwen' | 'deepseek' | 'mistral' | 'glm' | 'kimi';

export interface AtlasLinkTarget {
  tab: AtlasTab;
  /** Selected model on Architecture Map. */
  model?: string;
  /** Model A in Compare view. */
  a?: string;
  /** Model B in Compare view. */
  b?: string;
  /** Search query pre-filled on target tab (Catalog, Top Lists, Engines). */
  q?: string;
  /** Family filter on Catalog or Top Lists. */
  family?: string;
  /** Origin facet filter on Master Catalog. */
  origin?: string;
  /** Access facet filter on Master Catalog. */
  access?: string;
  /** Source filter on Catalog or Top Lists. */
  source?: string;
  /** Active family lineage tab on Lineages view. */
  lineage?: LineageFamilyId;
  /** Engine id focus on Engines view. */
  engine?: string;
}

const VALID_TABS = new Set<AtlasTab>(['catalog', 'map', 'compare', 'matrix', 'qwen', 'top', 'engines']);
const VALID_LINEAGES = new Set<LineageFamilyId>(['qwen', 'deepseek', 'mistral', 'glm', 'kimi']);

/**
 * Builds a real HTML hash hyperlink (#tab=...&...) that works identically
 * on localhost, GitHub Pages, and the single-file offline HTML export.
 */
export function buildAtlasHref(target: AtlasLinkTarget): string {
  const params = new URLSearchParams();
  params.set('tab', target.tab);
  if (target.model) params.set('model', target.model);
  if (target.a) params.set('a', target.a);
  if (target.b) params.set('b', target.b);
  if (target.q) params.set('q', target.q);
  if (target.family && target.family !== 'all' && target.family !== 'All') params.set('family', target.family);
  if (target.origin && target.origin !== 'all') params.set('origin', target.origin);
  if (target.access && target.access !== 'all') params.set('access', target.access);
  if (target.source && target.source !== 'all') params.set('source', target.source);
  if (target.lineage) params.set('lineage', target.lineage);
  if (target.engine) params.set('engine', target.engine);
  return `#${params.toString()}`;
}

export function parseAtlasHash(rawHash: string): AtlasLinkTarget | null {
  const clean = rawHash.replace(/^#\/?/, '').trim();
  if (!clean) return null;

  // Support simple legacy hashes like "#compare" or "#engines"
  if (!clean.includes('=')) {
    const maybeTab = clean as AtlasTab;
    return VALID_TABS.has(maybeTab) ? { tab: maybeTab } : null;
  }

  const params = new URLSearchParams(clean);
  const rawTab = params.get('tab') as AtlasTab | null;
  if (!rawTab || !VALID_TABS.has(rawTab)) return null;

  const target: AtlasLinkTarget = { tab: rawTab };
  const str = (key: string) => {
    const v = params.get(key)?.trim();
    return v && v.length <= 160 ? v : undefined;
  };
  target.model = str('model');
  target.a = str('a');
  target.b = str('b');
  target.q = str('q');
  target.family = str('family');
  target.origin = str('origin');
  target.access = str('access');
  target.source = str('source');
  target.engine = str('engine');
  const lin = str('lineage') as LineageFamilyId | undefined;
  if (lin && VALID_LINEAGES.has(lin)) target.lineage = lin;
  return target;
}

/** True only for unmodified primary-button clicks (lets Cmd/Ctrl/middle/right-click behave as real hyperlinks). */
export function isPlainLeftClick(e: React.MouseEvent<HTMLAnchorElement>): boolean {
  return (
    e.button === 0 &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.shiftKey &&
    !e.altKey
  );
}

/** Maps a model family label or ID to a Lineages view section when one exists. */
export function resolveLineageForFamily(familyLabel: string): LineageFamilyId | null {
  const s = familyLabel.toLowerCase();
  if (s.includes('qwen')) return 'qwen';
  if (s.includes('deepseek')) return 'deepseek';
  if (s.includes('mistral')) return 'mistral';
  if (s.includes('glm') || s.includes('zhipu') || s.includes('z.ai')) return 'glm';
  if (s.includes('kimi') || s.includes('moonshot')) return 'kimi';
  return null;
}

/**
 * Extracts a clean search token for "Find related derivatives / same base" links.
 * E.g. "Qwen/Qwen3.8-27B" -> "qwen3.8-27b", "Nemotron Coalition pretrain (...)" -> "nemotron".
 */
export function extractBaseQueryToken(baseModel?: string | null): string | null {
  if (!baseModel) return null;
  const repoLeaf = baseModel.includes('/') ? baseModel.split('/').pop() ?? baseModel : baseModel;
  const versionHit = repoLeaf.match(/(qwen[\s_-]?\d+(?:\.\d+)?(?:[-_\s]?(?:flash[-_\s]?next|\d+[bB]))?|llama[\s_-]?\d+(?:\.\d+)?(?:[-_\s]?\d+[bB])?|deepseek[\s_-]?(?:r1|v\d+(?:\.\d+)?)|glm[\s_-]?\d+(?:\.\d+)?|gemma[\s_-]?\d+(?:\.\d+)?|hy4(?:\.\d+)?|nemotron)/i);
  if (versionHit) return versionHit[1].toLowerCase().replace(/\s+/g, '-');
  const firstWord = repoLeaf.trim().split(/[\s/(]+/)[0];
  return firstWord && firstWord.length >= 3 ? firstWord.toLowerCase() : null;
}
