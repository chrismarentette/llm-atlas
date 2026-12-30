/**
 * Smart fuzzy + exclusion ("rejection") search engine for the Atlas.
 *
 * Supported syntax:
 *   - Plain words / typo-tolerant fuzzy terms:  `deepsek`, `ornth`, `qwn 3.8`
 *   - Quoted phrases:                           `"quant repack"`
 *   - Exclusion / rejection:                    `-closed`, `!gguf`, `NOT quant`, `-"other maker"`
 *   - Field-scoped include / exclude:           `family:qwen`, `-origin:quant-repack`, `base:qwen3.8-27b`
 *   - Alternatives:                             `qwen OR deepseek -closed`, `metal | cuda`
 */

export interface SearchToken {
  raw: string;
  value: string;
  field?: string;
  negated: boolean;
  quoted: boolean;
}

export interface ParsedSearchQuery {
  raw: string;
  /** Disjunctive groups separated by OR / |. Each group is an AND list of positive tokens. */
  orGroups: SearchToken[][];
  /** Global exclusion tokens (must NOT match). */
  excludes: SearchToken[];
  /** Flattened positive tokens for UI chip display. */
  includes: SearchToken[];
  isEmpty: boolean;
}

export interface SearchableDocument {
  /** High-priority label/title (e.g. model name, repo id, engine name). */
  primary?: string;
  /** Full searchable body text. */
  text: string;
  fields?: Record<string, string | string[] | null | undefined>;
}

export interface FuzzyMatchResult {
  matched: boolean;
  score: number;
}

const TOKEN_RE = /(-|!)?(?:([a-zA-Z_][a-zA-Z0-9_-]*):)?(?:"([^"]+)"|'([^']+)'|(\S+))/g;

export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { raw: '', orGroups: [], excludes: [], includes: [], isEmpty: true };
  }

  const orGroups: SearchToken[][] = [[]];
  const excludes: SearchToken[] = [];
  const includes: SearchToken[] = [];

  let pendingNegate = false;
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(trimmed)) !== null) {
    const fullRaw = m[0];
    const prefix = m[1];
    const field = m[2]?.toLowerCase();
    const quotedVal = m[3] ?? m[4];
    const bareVal = m[5];
    const value = (quotedVal ?? bareVal ?? '').trim().toLowerCase();
    if (!value) continue;

    // Handle standalone OR / |
    if (!prefix && !field && !quotedVal && (value === 'or' || value === '|')) {
      if (orGroups[orGroups.length - 1].length > 0) {
        orGroups.push([]);
      }
      pendingNegate = false;
      continue;
    }

    // Handle standalone NOT keyword
    if (!prefix && !field && !quotedVal && value === 'not') {
      pendingNegate = true;
      continue;
    }

    // Ignore bare "-" while typing
    if (!field && !quotedVal && (fullRaw === '-' || fullRaw === '!')) {
      continue;
    }

    const negated = Boolean(prefix) || pendingNegate;
    pendingNegate = false;

    const token: SearchToken = {
      raw: negated && !prefix ? `NOT ${fullRaw}` : fullRaw,
      value,
      field,
      negated,
      quoted: Boolean(quotedVal),
    };

    if (negated) {
      excludes.push(token);
    } else {
      orGroups[orGroups.length - 1].push(token);
      includes.push(token);
    }
  }

  const nonEmptyGroups = orGroups.filter((g) => g.length > 0);
  return {
    raw: trimmed,
    orGroups: nonEmptyGroups,
    excludes,
    includes,
    isEmpty: nonEmptyGroups.length === 0 && excludes.length === 0,
  };
}

/** Bounded Damerau-Levenshtein distance with early exit once > maxDist. */
function damerauLevenshtein(a: string, b: string, maxDist: number): number {
  const alen = a.length;
  const blen = b.length;
  if (Math.abs(alen - blen) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev2 = new Array<number>(blen + 1).fill(0);
  let prev = new Array<number>(blen + 1);
  for (let j = 0; j <= blen; j++) prev[j] = j;

  for (let i = 1; i <= alen; i++) {
    const curr = new Array<number>(blen + 1);
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);

    for (let j = 1; j <= blen; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        ca === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === cb
      ) {
        val = Math.min(val, prev2[j - 2] + cost);
      }
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (rowMin > maxDist) return maxDist + 1;
    prev2 = prev;
    prev = curr;
  }

  return prev[blen];
}

function isOrderedSubsequence(needle: string, haystack: string): boolean {
  if (needle.length < 3) return false;
  let i = 0;
  let j = 0;
  while (i < needle.length && j < haystack.length) {
    if (needle.charCodeAt(i) === haystack.charCodeAt(j)) i++;
    j++;
  }
  return i === needle.length;
}

function splitWords(text: string): string[] {
  return text.split(/[^a-z0-9.]+/).filter((w) => w.length >= 2);
}

/** Matches dotless version tokens like `41` -> `v4.1`, `38` -> `Qwen3.8`, `v41` -> `V4.1`, `41` -> `4.1.0`. */
function matchDotlessVersion(needle: string, haystack: string): boolean {
  const m = needle.match(/^([vr])?(\d{2,4})$/);
  if (!m) return false;
  const prefix = m[1];
  const digits = m[2];
  const re = /([a-z]?)(\d+\.\d+(?:\.\d+)?)/g;
  let hit: RegExpExecArray | null;
  while ((hit = re.exec(haystack)) !== null) {
    const verRaw = hit[2];
    const verDigits = verRaw.replace(/\./g, '');
    const verNoTrailZero = verRaw.replace(/\.0$/, '').replace(/\./g, '');
    if (verDigits === digits || verNoTrailZero === digits) {
      if (!prefix || hit[1] === prefix) return true;
    }
  }
  return false;
}

/**
 * Returns match score (0 = no match, higher = stronger match).
 * Strict mode is used for exclusions so `-qwen` doesn't accidentally reject
 * unrelated models via fuzzy distance.
 */
function scoreTermAgainstText(needle: string, haystack: string, allowFuzzy: boolean): number {
  if (!needle || !haystack) return 0;

  // Exact substring
  const idx = haystack.indexOf(needle);
  if (idx !== -1) {
    const atWordStart = idx === 0 || /[^a-z0-9]/.test(haystack[idx - 1]);
    if (haystack === needle) return 120;
    if (idx === 0) return 95;
    return atWordStart ? 78 : 60;
  }

  if (!allowFuzzy) return 0;

  // Dotless dotted-version matching (works for 2-digit versions too: `41` -> `v4.1`, `38` -> `qwen3.8`)
  if (/^[vr]?\d{2,4}$/.test(needle)) {
    return matchDotlessVersion(needle, haystack) ? 52 : 0;
  }

  if (needle.length < 3) return 0;

  // Check normalized alphanumeric match (so "qwen38" matches "qwen3.8", "llamacpp" matches "llama.cpp")
  const normNeedle = needle.replace(/[^a-z0-9]/g, '');
  const normHay = haystack.replace(/[^a-z0-9]/g, '');
  if (normNeedle.length >= 3 && normHay.includes(normNeedle)) {
    return 54;
  }

  // Also match when a user drops the `v` before a version number (e.g. "deepseek41" -> "DeepSeek-V4.1")
  if (normNeedle.length >= 4) {
    const noVerVHay = haystack.replace(/([a-z])[-_\s]?v(?=\d)/g, '$1').replace(/[^a-z0-9]/g, '');
    if (noVerVHay.includes(normNeedle)) {
      return 50;
    }
  }

  // Word-level bounded typo tolerance (Damerau-Levenshtein)
  const words = splitWords(haystack);
  const needleHasDigits = /\d/.test(needle);
  const maxDist = needle.length <= 4 ? 1 : needle.length <= 8 ? 1 : 2;
  let best = 0;
  for (const w of words) {
    // Don't let deleting version digits turn e.g. `deepseek41` into `deepseek`
    if (needleHasDigits && !/\d/.test(w)) continue;
    const dist = damerauLevenshtein(needle, w, maxDist);
    if (dist <= maxDist) {
      const score = dist === 0 ? 85 : dist === 1 ? 42 : 28;
      if (score > best) best = score;
    } else if (w.length >= needle.length && needle.length >= 4) {
      // Prefix fuzzy check (e.g., "ktransfrm" vs "ktransformers")
      const prefixDist = damerauLevenshtein(needle, w.slice(0, needle.length), 1);
      if (prefixDist <= 1 && 34 > best) best = 34;
    }
    if (best === 42 && maxDist === 1) break;
  }
  if (best > 0) return best;

  // Ordered subsequence fallback for longer abbreviation queries (e.g., "qwn38", "edg0", "ornth")
  if (normNeedle.length >= 4 && normNeedle.length <= 14) {
    for (const w of words) {
      const nw = w.replace(/[^a-z0-9]/g, '');
      if (nw.length >= normNeedle.length && nw.length <= normNeedle.length + 5 && isOrderedSubsequence(normNeedle, nw)) {
        return 22;
      }
    }
  }

  return 0;
}

function getFieldText(doc: SearchableDocument, field: string): string {
  const fields = doc.fields;
  if (!fields) return '';
  // Support helpful short aliases (e.g. "maker" -> "provider", "fam" -> "family")
  const aliasMap: Record<string, string[]> = {
    fam: ['family'],
    family: ['family'],
    maker: ['provider', 'org', 'family'],
    org: ['provider', 'org', 'family'],
    provider: ['provider', 'org'],
    orig: ['origin'],
    origin: ['origin'],
    lineage: ['origin', 'base'],
    base: ['base'],
    derived: ['origin', 'base'],
    acc: ['access'],
    access: ['access'],
    fmt: ['format', 'formats'],
    format: ['format', 'formats'],
    lic: ['license'],
    license: ['license'],
    src: ['source'],
    source: ['source'],
    mod: ['modality'],
    modality: ['modality'],
    tier: ['fit', 'class'],
    fit: ['fit'],
    class: ['class'],
    type: ['type'],
    arch: ['type', 'family'],
    back: ['backend', 'backends'],
    backend: ['backend', 'backends'],
    stat: ['status'],
    status: ['status'],
    cat: ['category'],
    category: ['category'],
    aff: ['affinity'],
    affinity: ['affinity'],
    host: ['hosting'],
    hosting: ['hosting'],
  };
  const keys = aliasMap[field] ?? [field];
  const parts: string[] = [];
  for (const k of keys) {
    const val = fields[k];
    if (!val) continue;
    if (Array.isArray(val)) parts.push(val.join(' '));
    else parts.push(val);
  }
  return parts.join(' ').toLowerCase();
}

function scoreToken(token: SearchToken, doc: SearchableDocument, allowFuzzy: boolean): number {
  const lowerText = doc.text;
  const lowerPrimary = doc.primary ?? '';
  if (token.field) {
    const fieldText = getFieldText(doc, token.field);
    if (!fieldText) return 0;
    return scoreTermAgainstText(token.value, fieldText, allowFuzzy && !token.quoted);
  }
  const primaryScore = lowerPrimary
    ? scoreTermAgainstText(token.value, lowerPrimary, allowFuzzy && !token.quoted)
    : 0;
  const bodyScore = scoreTermAgainstText(token.value, lowerText, allowFuzzy && !token.quoted);
  if (primaryScore > 0) return Math.round(primaryScore * 1.5) + (bodyScore > 0 ? 10 : 0);
  return bodyScore;
}

/**
 * Evaluates a pre-parsed search query against a document.
 * Always use strict substring matching for exclusions so rejecting `-qwen`
 * never hides an unrelated model via fuzzy similarity.
 */
export function matchFuzzyQuery(parsed: ParsedSearchQuery, doc: SearchableDocument): FuzzyMatchResult {
  if (parsed.isEmpty) return { matched: true, score: 0 };

  const normalizedDoc: SearchableDocument = {
    primary: doc.primary ? doc.primary.toLowerCase() : undefined,
    text: doc.text.toLowerCase(),
    fields: doc.fields,
  };

  // Reject immediately if ANY exclusion matches strictly
  for (const ex of parsed.excludes) {
    if (scoreToken(ex, normalizedDoc, false) > 0) {
      return { matched: false, score: 0 };
    }
  }

  // Only exclusions? Everything surviving matches!
  if (parsed.orGroups.length === 0) {
    return { matched: true, score: 1 };
  }

  let bestGroupScore = 0;
  for (const group of parsed.orGroups) {
    let groupScore = 0;
    let allHit = true;
    for (const tok of group) {
      const s = scoreToken(tok, normalizedDoc, true);
      if (s <= 0) {
        allHit = false;
        break;
      }
      groupScore += s;
    }
    if (allHit && groupScore > bestGroupScore) {
      bestGroupScore = groupScore;
    }
  }

  return bestGroupScore > 0 ? { matched: true, score: bestGroupScore } : { matched: false, score: 0 };
}

/** Removes a single chip's raw token string cleanly from a query input. */
export function removeTokenFromQuery(rawQuery: string, tokenRaw: string): string {
  const escaped = tokenRaw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const next = rawQuery
    .replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'i'), ' ')
    .replace(/\s+(?:OR|\|)\s*$/i, '')
    .replace(/^\s*(?:OR|\|)\s+/i, '')
    .replace(/\s+(?:OR|\|)\s+(?:OR|\|)\s+/gi, ' OR ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return next;
}

/** Appends a filter or exclusion chip token to a query input if not already present. */
export function appendTokenToQuery(rawQuery: string, token: string): string {
  const trimmed = rawQuery.trim();
  if (!trimmed) return token;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'i').test(trimmed)) return trimmed;
  return `${trimmed} ${token}`;
}
