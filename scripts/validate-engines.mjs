import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const argv = process.argv.slice(2);
const urlSampleArg = argv.find((a) => a === '--check-urls' || a.startsWith('--check-urls='));
const urlSampleSize = urlSampleArg ? Number(urlSampleArg.split('=')[1] ?? 5) || 5 : 0;
const emitSummary = argv.includes('--summary') || Boolean(process.env.GITHUB_STEP_SUMMARY);

const VALID_CATEGORIES = new Set([
  'datacenter',
  'universal',
  'llama-fork',
  'consumer-quant',
  'tiered-moe',
  'rust-native',
  'bespoke-hw',
  'vendor-edge',
  'legacy',
]);

const VALID_STATUSES = new Set([
  'VERIFIED',
  'UNVERIFIED',
  'CLEAN-ROOM ONLY',
  'QUIET',
  'MAINTENANCE',
  'ARCHIVED',
]);

const VALID_BACKENDS = new Set([
  'cuda',
  'ada',
  'blackwell',
  'rocm',
  'strix-halo',
  'metal',
  'vulkan',
  'sycl',
  'cpu',
  'nvme',
]);

const filePath = path.resolve(process.cwd(), 'data/engines.json');
const raw = fs.readFileSync(filePath, 'utf8');
const parsed = JSON.parse(raw);

const errors = [];
const warnings = [];
const seenRepoUrls = new Map();
const seenRepos = new Map();

if (!parsed || typeof parsed !== 'object') {
  errors.push('Root value must be an object.');
}
if (!Array.isArray(parsed.engines)) {
  errors.push('data/engines.json must contain an "engines" array.');
} else {
  const seenIds = new Set();
  parsed.engines.forEach((eng, idx) => {
    const label = `engines[${idx}] (${eng?.id ?? 'missing-id'})`;
    if (!eng || typeof eng !== 'object') {
      errors.push(`${label}: entry must be an object.`);
      return;
    }
    if (typeof eng.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,48}$/.test(eng.id)) {
      errors.push(`${label}: invalid id (use lowercase letters, digits, hyphens).`);
    } else if (seenIds.has(eng.id)) {
      errors.push(`${label}: duplicate id.`);
    } else {
      seenIds.add(eng.id);
    }

    for (const field of ['name', 'repo', 'license', 'summary']) {
      if (typeof eng[field] !== 'string' || eng[field].trim().length === 0) {
        errors.push(`${label}: "${field}" must be a non-empty string.`);
      }
    }

    if (eng.repoUrl !== undefined) {
      try {
        const u = new URL(eng.repoUrl);
        if (u.protocol !== 'https:') {
          errors.push(`${label}: repoUrl must use https://`);
        } else if (!u.hostname || u.username || u.password) {
          errors.push(`${label}: repoUrl must be a public host without credentials.`);
        } else if (u.pathname.split('/').filter(Boolean).length < 2) {
          errors.push(`${label}: repoUrl must point to a repository (https://host/owner/repo).`);
        } else {
          const key = `${u.hostname}${u.pathname.replace(/\.git$/i, '').replace(/\/+$/, '')}`.toLowerCase();
          if (seenRepoUrls.has(key)) {
            errors.push(`${label}: duplicate repoUrl (also used by "${seenRepoUrls.get(key)}").`);
          } else {
            seenRepoUrls.set(key, eng.id ?? 'unknown');
          }
        }
      } catch {
        errors.push(`${label}: repoUrl is not a valid URL.`);
      }
    }

    if (typeof eng.repo === 'string' && eng.repo.trim()) {
      const repoKey = eng.repo.trim().toLowerCase().replace(/\.git$/i, '').replace(/\/+$/, '');
      if (seenRepos.has(repoKey)) {
        errors.push(`${label}: duplicate repo "${eng.repo}" (also used by "${seenRepos.get(repoKey)}").`);
      } else {
        seenRepos.set(repoKey, eng.id ?? 'unknown');
      }
    }

    if (!VALID_CATEGORIES.has(eng.category)) {
      errors.push(`${label}: invalid category "${eng.category}".`);
    }

    if (!Array.isArray(eng.status) || eng.status.length === 0 || eng.status.some((s) => !VALID_STATUSES.has(s))) {
      errors.push(`${label}: invalid status array.`);
    }

    if (!Array.isArray(eng.backends) || eng.backends.some((b) => !VALID_BACKENDS.has(b))) {
      errors.push(`${label}: invalid backends array.`);
    }

    if (!Array.isArray(eng.formats) || eng.formats.length === 0 || eng.formats.some((f) => typeof f !== 'string' || !f.trim())) {
      errors.push(`${label}: formats must be a non-empty string array.`);
    }

    if (typeof eng.defaultMultiplier !== 'number' || eng.defaultMultiplier < 0.3 || eng.defaultMultiplier > 2.5) {
      errors.push(`${label}: defaultMultiplier must be a number between 0.3 and 2.5.`);
    }

    if (typeof eng.supportsSpeculative !== 'boolean' || typeof eng.supportsOffload !== 'boolean') {
      errors.push(`${label}: supportsSpeculative and supportsOffload must be booleans.`);
    }

    if (!Array.isArray(eng.modelAffinity)) {
      errors.push(`${label}: modelAffinity must be an array.`);
    }
  });
}

async function checkUrlSample(engines, sampleSize) {
  const targets = [];
  const step = Math.max(1, Math.floor(engines.length / Math.max(1, sampleSize)));
  for (let i = 0; i < engines.length && targets.length < sampleSize; i += step) {
    const eng = engines[i];
    if (typeof eng?.repoUrl === 'string') targets.push(eng);
  }
  const failures = [];
  for (const eng of targets) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      let res = await fetch(eng.repoUrl, { method: 'HEAD', redirect: 'follow', signal: controller.signal });
      if (res.status === 405 || res.status === 403) {
        res = await fetch(eng.repoUrl, { method: 'GET', redirect: 'follow', signal: controller.signal });
      }
      if (!res.ok) failures.push(`${eng.id}: ${eng.repoUrl} returned HTTP ${res.status}`);
    } catch (err) {
      failures.push(`${eng.id}: ${eng.repoUrl} unreachable (${err?.name || 'error'})`);
    } finally {
      clearTimeout(timer);
    }
  }
  return { checked: targets.map((e) => e.id), failures };
}

function buildSummary(engines, errorList, warningList, urlReport) {
  const lines = ['## Engine registry validation', ''];
  if (errorList.length === 0) {
    lines.push(`✅ Validated \`data/engines.json\` successfully (${engines.length} engines).`);
  } else {
    lines.push(`❌ Validation failed with ${errorList.length} error(s):`, '', ...errorList.map((e) => `- ${e}`));
  }
  const statusCounts = new Map();
  const categoryCounts = new Map();
  for (const eng of engines) {
    if (!eng || typeof eng !== 'object') continue;
    const statusKey = Array.isArray(eng.status) ? eng.status.join(', ') : 'invalid';
    statusCounts.set(statusKey, (statusCounts.get(statusKey) ?? 0) + 1);
    categoryCounts.set(eng.category ?? 'invalid', (categoryCounts.get(eng.category ?? 'invalid') ?? 0) + 1);
  }
  if (engines.length > 0) {
    lines.push('', '### Status breakdown', '', ...[...statusCounts.entries()].sort().map(([k, v]) => `- ${k}: ${v}`));
    lines.push('', '### Category breakdown', '', ...[...categoryCounts.entries()].sort().map(([k, v]) => `- ${k}: ${v}`));
  }
  if (warningList.length > 0) {
    lines.push('', '### Warnings', '', ...warningList.map((w) => `- ${w}`));
  }
  if (urlReport) {
    lines.push('', `### URL reachability sample (${urlReport.checked.length} checked)`, ``, ...(urlReport.failures.length > 0 ? urlReport.failures.map((f) => `- ${f}`) : ['- All sampled URLs responded OK.']));
  }
  lines.push('');
  return lines.join('\n');
}

let summaryUrlReport = null;
if (urlSampleSize > 0 && Array.isArray(parsed.engines)) {
  summaryUrlReport = await checkUrlSample(parsed.engines, urlSampleSize);
  for (const failure of summaryUrlReport.failures) warnings.push(`URL check: ${failure}`);
}

if (emitSummary) {
  const summary = buildSummary(Array.isArray(parsed.engines) ? parsed.engines : [], errors, warnings, summaryUrlReport);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n', 'utf8');
  } else {
    fs.writeFileSync(path.resolve(process.cwd(), 'registry-validation-summary.md'), summary + '\n', 'utf8');
  }
}

if (warnings.length > 0) {
  for (const w of warnings) console.warn(`warning: ${w}`);
}

if (errors.length > 0) {
  console.error('Engine registry validation failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`Validated data/engines.json successfully (${parsed.engines.length} engines).`);
