#!/usr/bin/env node
/**
 * Local veracity spot-check helper for Inference & Model Atlas.
 *
 * Default (CI-safe, offline, read-only): validates data/engines.json,
 * data/veracity.json, and public/live-catalog.json (when present), and prints
 * the deterministic rotating sample that a maintainer/agent should spot-check.
 *
 * Rotation uses a persisted cursor in data/veracity.json (`rotation.cursor`)
 * over a deterministic pool of engines + curated models. Each run selects
 * 1-3 entries (default 3, configured by `rotation.entriesPerRun` or --count).
 *
 * --network is opt-in and performs at most 3 lightweight HEAD requests (one
 * per selected entry with an https source URL). No scraping, no deep dives.
 *
 * --mark-checked writes the checked entries, source links, result/confidence,
 * timestamp, next cursor, and history to data/veracity.json and updates
 * lastCheckedAt. Only run it after the local/manual check in docs/VERACITY.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_ENTRIES_PER_RUN = 3;
export const MAX_ENTRIES_PER_RUN = 3;
export const MAX_NETWORK_CHECKS = 3;
export const HISTORY_LIMIT = 104;
export const VALID_CONFIDENCE = new Set(['high', 'medium', 'low']);
export const VALID_RESULTS = new Set([
  'verified',
  'local-check',
  'network-reachable',
  'pass',
  'warn',
  'fail',
  'unverified',
]);

const scriptFile = fileURLToPath(import.meta.url);
const scriptDir = path.dirname(scriptFile);
const defaultRoot = path.resolve(scriptDir, '..');

const HELP = `Usage: node scripts/veracity-spotcheck.mjs [options]
       npm run veracity:check -- [options]

Offline-safe, read-only validation by default. Deterministically selects the
next 1-3 entries from the rotating engines + curated-models pool.

Options:
  --help                 Show this help and exit.
  --network              Opt-in: perform at most ${MAX_NETWORK_CHECKS} lightweight HEAD requests
                         to linked https source URLs of the selected entries.
  --strict-network       Exit non-zero if any --network HEAD check fails.
  --count <1-3>          Entries to sample this run (default: rotation.entriesPerRun or ${DEFAULT_ENTRIES_PER_RUN}).
  --checked-by <name>    Who performed the check (required for a meaningful history entry).
  --result <value>       Entry/run result: ${[...VALID_RESULTS].join('|')}.
  --confidence <level>   high|medium|low (default: medium; network failures force low).
  --notes <text>         Optional note stored in the history record.
  --mark-checked         After validation passes, record the sample + next cursor
                         and update data/veracity.json lastCheckedAt.
  --json                 Print the machine-readable summary instead of human lines.
  --root <dir>           Repository root override (used by tests).
  --now <ISO8601>        Fixed timestamp override (used by tests).

Rotation:
  Pool = sorted engines from data/engines.json interleaved with curated models
  parsed from src/data/moeAtlas.ts. Cursor advances modulo pool length and is
  persisted only with --mark-checked. Default/CI runs never modify files and
  never touch the network.
`;

function isIsoDate(value) {
  return typeof value === 'string' && value.trim().length > 0 && Number.isFinite(Date.parse(value));
}

function isHttpsUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function readJson(root, relPath, errors, required = true) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    if (required) errors.push(`${relPath}: missing`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    errors.push(`${relPath}: invalid JSON (${err.message})`);
    return null;
  }
}

export function parseArgs(argv) {
  const opts = {
    help: false,
    network: false,
    strictNetwork: false,
    markChecked: false,
    count: null,
    checkedBy: '',
    result: null,
    confidence: null,
    notes: '',
    json: false,
    root: defaultRoot,
    now: null,
    errors: [],
  };
  const valueFlags = new Set([
    '--count',
    '--checked-by',
    '--result',
    '--confidence',
    '--notes',
    '--root',
    '--now',
  ]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (valueFlags.has(arg)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        opts.errors.push(`${arg} requires a value`);
        continue;
      }
      i++;
      if (arg === '--count') opts.count = value;
      else if (arg === '--checked-by') opts.checkedBy = value;
      else if (arg === '--result') opts.result = value;
      else if (arg === '--confidence') opts.confidence = value;
      else if (arg === '--notes') opts.notes = value;
      else if (arg === '--root') opts.root = path.resolve(value);
      else if (arg === '--now') opts.now = value;
    } else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--network') opts.network = true;
    else if (arg === '--strict-network') opts.strictNetwork = true;
    else if (arg === '--mark-checked') opts.markChecked = true;
    else if (arg === '--json') opts.json = true;
    else opts.errors.push(`unknown option: ${arg}`);
  }
  return opts;
}

/** Lightweight parse of separately maintained curated model metadata (no TS runtime). */
export function parseCuratedModels(root) {
  const file = path.join(root, 'src/data/moeAtlas.ts');
  if (!fs.existsSync(file)) return [];
  let src;
  try {
    src = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const marker = 'export const MODELS: CuratedModel[] = [';
  const start = src.indexOf(marker);
  if (start < 0) return [];
  const rest = src.slice(start + marker.length);
  const end = rest.search(/\n\];/);
  if (end < 0) return [];
  const body = rest.slice(0, end);
  const blocks = body.split(/\n  \{\n/).slice(1);
  const models = [];
  for (const block of blocks) {
    const getStr = (field) => {
      const m = block.match(new RegExp(`\\b${field}:\\s*(['"])((?:\\\\.|(?!\\1).)*)\\1`));
      return m ? m[2].replace(/\\'/g, "'").replace(/\\"/g, '"') : null;
    };
    const getNum = (field) => {
      const m = block.match(new RegExp(`\\b${field}:\\s*(-?\\d+(?:\\.\\d+)?)`));
      return m ? Number(m[1]) : null;
    };
    const id = getStr('id');
    const name = getStr('name');
    if (!id || !name) continue;
    models.push({
      id,
      name,
      org: getStr('org'),
      totalB: getNum('totalB'),
      activeB: getNum('activeB'),
      totalDisplay: getStr('totalDisplay'),
      activeDisplay: getStr('activeDisplay'),
      nativeFormat: getStr('nativeFormat'),
    });
  }
  return models;
}

/**
 * Deterministic pool: engines (sorted by id) interleaved with curated models
 * (sorted by id) so each 3-entry run spans both kinds once both exist.
 */
export function buildPool(enginesPayload, curatedModels) {
  const engines = Array.isArray(enginesPayload?.engines) ? enginesPayload.engines : [];
  const engineEntries = engines
    .filter((eng) => eng && typeof eng.id === 'string')
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id, 'en'))
    .map((eng) => ({
      id: `engine:${eng.id}`,
      kind: 'engine',
      refId: eng.id,
      name: eng.name,
      sourceUrl: isHttpsUrl(eng.repoUrl) ? eng.repoUrl : null,
      checks: [
        'repo URL reachable (if --network)',
        'license/status still accurate',
        'backends/formats support claims',
        'speculative/offload flags',
      ],
      claims: {
        repo: eng.repo,
        category: eng.category,
        status: Array.isArray(eng.status) ? eng.status.join(', ') : String(eng.status ?? ''),
        license: eng.license,
        backends: Array.isArray(eng.backends) ? eng.backends.join(', ') : '',
        formats: Array.isArray(eng.formats) ? eng.formats.join(', ') : '',
        supportsSpeculative: eng.supportsSpeculative,
        supportsOffload: eng.supportsOffload,
      },
    }));

  const modelEntries = (Array.isArray(curatedModels) ? curatedModels : [])
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id, 'en'))
    .map((model) => ({
      id: `model:${model.id}`,
      kind: 'curated-model',
      refId: model.id,
      name: model.name,
      sourceUrl: null,
      checks: [
        'curated org/name labels',
        'total/active parameter displays match underlying numbers',
        'native format/quantization claim',
        'compare with live snapshot/primary model card when available',
      ],
      claims: {
        org: model.org,
        totalB: model.totalB,
        activeB: model.activeB,
        totalDisplay: model.totalDisplay,
        activeDisplay: model.activeDisplay,
        nativeFormat: model.nativeFormat,
      },
    }));

  const pool = [];
  const maxLen = Math.max(engineEntries.length, modelEntries.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < engineEntries.length) pool.push(engineEntries[i]);
    if (i < modelEntries.length) pool.push(modelEntries[i]);
  }
  return pool;
}

export function selectSample(pool, cursor, count) {
  if (!Array.isArray(pool) || pool.length === 0) return { selected: [], nextCursor: 0 };
  const n = pool.length;
  const start = ((Number.isInteger(cursor) ? cursor : 0) % n + n) % n;
  const take = Math.min(Math.max(count, 1), Math.min(MAX_ENTRIES_PER_RUN, n));
  const selected = [];
  for (let i = 0; i < take; i++) selected.push(pool[(start + i) % n]);
  return { selected, nextCursor: (start + take) % n };
}

export function resolveEntryCount(opts, veracity, errors) {
  const raw =
    opts.count !== null && opts.count !== undefined
      ? opts.count
      : veracity?.rotation?.entriesPerRun ?? DEFAULT_ENTRIES_PER_RUN;
  const n = typeof raw === 'string' ? Number(raw) : raw;
  if (!Number.isInteger(n) || n < 1 || n > MAX_ENTRIES_PER_RUN) {
    errors.push(`--count/rotation.entriesPerRun must be an integer between 1 and ${MAX_ENTRIES_PER_RUN} (got ${raw})`);
    return DEFAULT_ENTRIES_PER_RUN;
  }
  return n;
}

export async function runNetworkChecks(selected, fetchImpl = globalThis.fetch) {
  const targets = selected.filter((entry) => entry.sourceUrl).slice(0, MAX_NETWORK_CHECKS);
  const results = new Map();
  for (const entry of targets) {
    let outcome;
    try {
      const res = await fetchImpl(entry.sourceUrl, {
        method: 'HEAD',
        redirect: 'follow',
        signal: AbortSignal.timeout(8000),
        headers: { 'user-agent': 'llm-atlas-veracity-spotcheck/1.0' },
      });
      outcome = { status: res.status, ok: res.status >= 200 && res.status < 400, error: null };
    } catch (err) {
      outcome = { status: null, ok: false, error: err?.message || String(err) };
    }
    results.set(entry.id, outcome);
  }
  return { results, attempts: targets.length };
}

function validateVeracityMeta(veracity, errors, notes) {
  if (!veracity) return;
  if (!isIsoDate(veracity.lastCheckedAt)) errors.push('data/veracity.json: lastCheckedAt must be an ISO timestamp');
  if (typeof veracity.checkedBy !== 'string' || !veracity.checkedBy.trim()) {
    errors.push('data/veracity.json: checkedBy must be a non-empty string');
  }
  if (isIsoDate(veracity.lastCheckedAt)) notes.push(`last veracity checked: ${veracity.lastCheckedAt}`);

  if (veracity.rotation !== undefined) {
    const r = veracity.rotation;
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      errors.push('data/veracity.json: rotation must be an object');
    } else {
      if (!Number.isInteger(r.cursor) || r.cursor < 0) {
        errors.push('data/veracity.json: rotation.cursor must be a non-negative integer');
      }
      if (r.entriesPerRun !== undefined && (!Number.isInteger(r.entriesPerRun) || r.entriesPerRun < 1 || r.entriesPerRun > MAX_ENTRIES_PER_RUN)) {
        errors.push(`data/veracity.json: rotation.entriesPerRun must be an integer between 1 and ${MAX_ENTRIES_PER_RUN}`);
      }
      if (r.updatedAt !== undefined && !isIsoDate(r.updatedAt)) {
        errors.push('data/veracity.json: rotation.updatedAt must be an ISO timestamp');
      }
    }
  }

  if (veracity.history !== undefined) {
    if (!Array.isArray(veracity.history)) {
      errors.push('data/veracity.json: history must be an array');
    } else {
      veracity.history.forEach((rec, idx) => {
        const label = `data/veracity.json: history[${idx}]`;
        if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
          errors.push(`${label} must be an object`);
          return;
        }
        if (!isIsoDate(rec.checkedAt)) errors.push(`${label}.checkedAt must be an ISO timestamp`);
        if (typeof rec.checkedBy !== 'string' || !rec.checkedBy.trim()) {
          errors.push(`${label}.checkedBy must be a non-empty string`);
        }
        if (rec.result !== undefined && !VALID_RESULTS.has(rec.result)) {
          errors.push(`${label}.result must be one of ${[...VALID_RESULTS].join(', ')}`);
        }
        if (rec.confidence !== undefined && !VALID_CONFIDENCE.has(rec.confidence)) {
          errors.push(`${label}.confidence must be high|medium|low`);
        }
        if (!Array.isArray(rec.entries) || rec.entries.length === 0) {
          errors.push(`${label}.entries must be a non-empty array`);
        } else {
          rec.entries.forEach((entry, eidx) => {
            const elabel = `${label}.entries[${eidx}]`;
            if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
              errors.push(`${elabel} must be an object`);
              return;
            }
            if (typeof entry.id !== 'string' || !entry.id.trim()) errors.push(`${elabel}.id must be a non-empty string`);
            if (typeof entry.result !== 'string' || !VALID_RESULTS.has(entry.result)) {
              errors.push(`${elabel}.result must be one of ${[...VALID_RESULTS].join(', ')}`);
            }
            if (!VALID_CONFIDENCE.has(entry.confidence)) {
              errors.push(`${elabel}.confidence must be high|medium|low`);
            }
            if (entry.sourceUrl !== null && entry.sourceUrl !== undefined && !isHttpsUrl(entry.sourceUrl)) {
              errors.push(`${elabel}.sourceUrl must be an https URL or null`);
            }
          });
        }
        for (const key of ['cursorBefore', 'cursorAfter', 'nextCursor']) {
          if (rec[key] !== undefined && (!Number.isInteger(rec[key]) || rec[key] < 0)) {
            errors.push(`${label}.${key} must be a non-negative integer`);
          }
        }
      });
    }
  }
}

function validateSnapshot(snapshot, errors, notes) {
  if (!snapshot) {
    notes.push('no public/live-catalog.json present (snapshot checks skipped)');
    return;
  }
  if (!isIsoDate(snapshot.fetchedAt)) errors.push('public/live-catalog.json: fetchedAt must be an ISO timestamp');
  const orModels = Array.isArray(snapshot.openrouterModels) ? snapshot.openrouterModels : null;
  const hfModels = Array.isArray(snapshot.huggingfaceModels) ? snapshot.huggingfaceModels : null;
  if (!orModels) errors.push('public/live-catalog.json: openrouterModels must be an array');
  if (!hfModels) errors.push('public/live-catalog.json: huggingfaceModels must be an array');
  if (orModels && snapshot.sources?.openrouter?.count !== orModels.length) {
    errors.push('public/live-catalog.json: openrouter count does not match openrouterModels length');
  }
  if (hfModels && snapshot.sources?.huggingface?.count !== hfModels.length) {
    errors.push('public/live-catalog.json: huggingface count does not match huggingfaceModels length');
  }
  if (!snapshot.sources?.openrouter?.ok && !snapshot.sources?.huggingface?.ok) {
    errors.push('public/live-catalog.json: both live sources are marked failed');
  }
  const seen = new Set();
  for (const [label, list] of [['openrouter', orModels || []], ['huggingface', hfModels || []]]) {
    for (const item of list) {
      if (!item || typeof item.id !== 'string' || !item.id.trim()) {
        errors.push(`public/live-catalog.json: ${label} entry missing id`);
        continue;
      }
      if (seen.has(`${label}:${item.id}`)) errors.push(`public/live-catalog.json: duplicate ${label} id ${item.id}`);
      seen.add(`${label}:${item.id}`);
      if (typeof item.url !== 'string' || !item.url.startsWith('https://')) {
        errors.push(`public/live-catalog.json: ${label} ${item.id} has non-https url`);
      }
    }
  }
  if (isIsoDate(snapshot.fetchedAt)) notes.push(`snapshot fetched: ${snapshot.fetchedAt}`);
}

function validateEngines(root, errors, notes) {
  const localValidator = path.join(root, 'scripts/validate-engines.mjs');
  const validator = fs.existsSync(localValidator) ? localValidator : path.join(scriptDir, 'validate-engines.mjs');
  if (!fs.existsSync(validator)) {
    errors.push('scripts/validate-engines.mjs: missing');
    return;
  }
  const validation = spawnSync(process.execPath, [validator], {
    cwd: root,
    encoding: 'utf8',
  });
  if (validation.status !== 0) {
    errors.push(`data/engines.json validation failed:\n${validation.stdout || ''}${validation.stderr || ''}`);
  } else {
    notes.push(validation.stdout.trim().split('\n').pop() || 'engines.json valid');
  }
}

export async function run(argv = process.argv.slice(2), deps = {}) {
  const opts = parseArgs(argv);
  if (opts.help) {
    return { code: 0, out: [HELP.trimEnd()], json: { help: true } };
  }
  const errors = [...opts.errors];
  const notes = [];
  const root = opts.root;

  // 1. Registry schema validation (same check as CI).
  validateEngines(root, errors, notes);

  // 2. Veracity metadata must be present and well-formed (old schema allowed).
  const veracity = readJson(root, 'data/veracity.json', errors);
  validateVeracityMeta(veracity, errors, notes);

  // Optional metadata validation for CLI result/confidence/timestamp.
  if (opts.result !== null && !VALID_RESULTS.has(opts.result)) {
    errors.push(`--result must be one of ${[...VALID_RESULTS].join(', ')}`);
  }
  if (opts.confidence !== null && !VALID_CONFIDENCE.has(opts.confidence)) {
    errors.push('--confidence must be high|medium|low');
  }
  let now = null;
  if (opts.now !== null) {
    if (!isIsoDate(opts.now)) errors.push('--now must be an ISO timestamp');
    else now = new Date(opts.now).toISOString();
  }
  const count = resolveEntryCount(opts, veracity, errors);

  // 3. Optional static snapshot integrity checks.
  const snapshot = readJson(root, 'public/live-catalog.json', errors, false);
  validateSnapshot(snapshot, errors, notes);

  // 4. Deterministic rotation sample over engines + curated models.
  const enginesPayload = readJson(root, 'data/engines.json', errors);
  const curatedModels = parseCuratedModels(root);
  const pool = buildPool(enginesPayload, curatedModels);
  if (pool.length === 0) errors.push('rotation pool is empty (no engines or curated models found)');
  const cursorBefore = Number.isInteger(veracity?.rotation?.cursor) ? veracity.rotation.cursor : 0;
  const { selected, nextCursor } = selectSample(pool, cursorBefore, count);
  if (selected.length > 0) {
    notes.push(
      `rotation pool=${pool.length} (engines=${pool.filter((e) => e.kind === 'engine').length}, models=${pool.filter((e) => e.kind === 'curated-model').length}) cursor=${cursorBefore}->${nextCursor}`
    );
    notes.push(`next sample (${selected.length}): ${selected.map((e) => e.id).join(', ')}`);
  }

  // 5. Optional bounded network checks (only with explicit --network).
  let networkResults = new Map();
  let networkAttempts = 0;
  if (opts.network && errors.length === 0) {
    const fetchImpl = deps.fetchImpl || globalThis.fetch;
    const net = await runNetworkChecks(selected, fetchImpl);
    networkResults = net.results;
    networkAttempts = net.attempts;
    notes.push(`network HEAD checks attempted: ${networkAttempts} (budget ${MAX_NETWORK_CHECKS})`);
  }

  const checkedBy = opts.checkedBy.trim() || veracity?.checkedBy || 'local maintainer';
  const timestamp = now || new Date().toISOString();
  const entries = selected.map((entry) => {
    const net = networkResults.get(entry.id);
    let result;
    let confidence = opts.confidence || 'medium';
    if (opts.result) result = opts.result;
    else if (net) result = net.ok ? 'network-reachable' : 'warn';
    else result = 'local-check';
    if (net && !net.ok) {
      confidence = 'low';
      if (!opts.result || opts.result === 'verified') result = 'warn';
    }
    const mapped = {
      id: entry.id,
      kind: entry.kind,
      refId: entry.refId,
      name: entry.name,
      sourceUrl: entry.sourceUrl,
      result,
      confidence,
      checks: entry.checks,
      claims: entry.claims,
    };
    if (net) {
      mapped.httpStatus = net.status;
      if (net.error) mapped.error = net.error;
    } else if (opts.network && !entry.sourceUrl) {
      mapped.note = 'no-linked-public-source-url';
    }
    return mapped;
  });

  const anyWarn = entries.some((e) => e.result === 'warn' || e.result === 'fail');
  const runResult = opts.result || (anyWarn ? 'warn' : 'pass');
  const runConfidence = opts.confidence || 'medium';
  const historyRecord = {
    checkedAt: timestamp,
    checkedBy,
    method: `scripts/veracity-spotcheck.mjs${opts.network ? ' + HEAD source links' : ''}`,
    result: runResult,
    confidence: runConfidence,
    network: Boolean(opts.network),
    networkChecks: networkAttempts,
    cursorBefore,
    cursorAfter: nextCursor,
    nextCursor,
    entries,
  };
  if (opts.notes.trim()) historyRecord.notes = opts.notes.trim();

  // 6. Metadata update only after validation passes and --mark-checked is explicit.
  let wrote = false;
  if (errors.length === 0 && opts.markChecked) {
    const priorHistory = Array.isArray(veracity?.history) ? veracity.history : [];
    const next = {
      ...(veracity || {}),
      lastCheckedAt: timestamp,
      checkedBy,
      rotation: {
        ...(veracity?.rotation || {}),
        cursor: nextCursor,
        entriesPerRun: count,
        updatedAt: timestamp,
      },
      history: [...priorHistory, historyRecord].slice(-HISTORY_LIMIT),
    };
    fs.writeFileSync(path.join(root, 'data/veracity.json'), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    wrote = true;
    notes.push(`updated data/veracity.json lastCheckedAt=${timestamp} cursor=${cursorBefore}->${nextCursor} history=${next.history.length}`);
  }

  for (const entry of entries) {
    const net = networkResults.get(entry.id);
    if (net) {
      if (net.ok) notes.push(`network OK ${net.status} ${entry.id} ${entry.sourceUrl}`);
      else notes.push(`network WARN ${entry.id} ${entry.sourceUrl} ${net.status ?? net.error}`);
    }
  }

  if (opts.strictNetwork && opts.network && networkAttempts > 0) {
    for (const entry of entries) {
      const net = networkResults.get(entry.id);
      if (net && !net.ok) errors.push(`strict-network: ${entry.id} failed (${net.status ?? net.error})`);
    }
  }

  const exitCode = errors.length > 0 ? 1 : 0;
  const summary = {
    ok: exitCode === 0,
    wrote,
    lastCheckedAt: timestamp,
    checkedBy,
    rotation: { cursorBefore, nextCursor, entriesPerRun: count, poolSize: pool.length },
    network: { requested: Boolean(opts.network), attempts: networkAttempts, budget: MAX_NETWORK_CHECKS },
    entries,
    historyRecord,
    notes,
    errors,
  };

  if (opts.json) {
    return { code: exitCode, out: [JSON.stringify(summary, null, 2)], json: summary };
  }

  const out = [];
  for (const note of notes) out.push(`PASS: ${note}`);
  for (const entry of entries) {
    const link = entry.sourceUrl || '(no linked public source URL)';
    out.push(`CHECK: ${entry.id} [${entry.result}/${entry.confidence}] ${link}`);
  }
  if (errors.length > 0) {
    for (const err of errors) out.push(`FAIL: ${err}`);
  } else if (!opts.markChecked) {
    out.push('Veracity spot-check automated validation passed. Remember the manual deep-dive from docs/VERACITY.md before marking checked.');
  } else {
    out.push('Veracity spot-check passed and recorded in data/veracity.json.');
  }
  return { code: exitCode, out, err: errors.map((e) => `FAIL: ${e}`), json: summary };
}

const isMain =
  process.argv[1] !== undefined && pathToFileURL(path.resolve(process.argv[1])).href === pathToFileURL(scriptFile).href;

if (isMain) {
  const result = await run(process.argv.slice(2));
  for (const line of result.out) console.log(line);
  if (result.code !== 0) {
    if (result.err) for (const line of result.err) console.error(line);
    process.exit(result.code);
  }
}
