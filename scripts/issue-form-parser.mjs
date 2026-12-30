#!/usr/bin/env node
/**
 * Parse and validate a GitHub issue-form submission for a new inference engine.
 *
 * Pure Node.js ESM (no dependencies) so it can run locally and in CI without
 * `npm ci`. Output is always a conservative `UNVERIFIED` registry entry — this
 * script never upgrades status and never touches verified entries.
 *
 * Usage:
 *   node scripts/issue-form-parser.mjs --issue-file <path> [options]
 *
 * Options:
 *   --issue-file <path>   Markdown issue body rendered by GitHub issue forms (required)
 *   --issue-number <n>    Issue number for provenance in the draft PR body
 *   --issue-title <text>  Issue title (optional provenance only)
 *   --data <path>         Path to engines.json (default: data/engines.json)
 *   --apply               Append the validated entry to --data (writes JSON)
 *   --pr-body <path>      Write draft PR body markdown to this path
 *   --summary <path>      Write human-readable validation summary markdown
 *   --github-output <path> Append `key=value` step outputs (GITHUB_OUTPUT format)
 *   --fail-on-invalid     Exit 1 when validation fails (default: exit 0)
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const VALID_CATEGORIES = Object.freeze([
  'universal',
  'llama-fork',
  'tiered-moe',
  'bespoke-hw',
  'consumer-quant',
  'rust-native',
  'vendor-edge',
  'datacenter',
  'legacy',
]);

export const VALID_BACKENDS = Object.freeze([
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

// Labels must match .github/ISSUE_TEMPLATE/submit-engine.yml exactly.
export const FIELD_LABELS = Object.freeze({
  name: 'Engine Name',
  repoUrl: 'Public Repository URL',
  category: 'Category',
  license: 'License (SPDX)',
  backends: 'Supported Backends',
  formats: 'Weight Formats',
  capabilities: 'Notable Capabilities',
  summary: 'Short Factual Summary',
  affinity: 'Model / Hardware Affinity (optional)',
});

export const CAPABILITY_SPECULATIVE =
  'Native speculative drafting (MTP / DFlash2 / DSpark / EAGLE-3)';
export const CAPABILITY_OFFLOAD = 'Tiered offload (GPU -> Host RAM / NVMe)';
export const CAPABILITY_OPAQUE =
  'Ships opaque prebuilt installer or proprietary binaries (flag in note)';

const MAX_NAME = 100;
const MAX_LICENSE = 80;
const MAX_SUMMARY = 600;
const MAX_FORMATS = 20;
const MAX_AFFINITY = 10;

/** Remove control characters, HTML tags, markdown backticks, and collapse whitespace. */
export function sanitizeText(value, maxLength = 500) {
  if (typeof value !== 'string') return '';
  let out = value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/`+/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
  if (out.length > maxLength) {
    out = out.slice(0, maxLength).trim();
  }
  return out;
}

/** Split a rendered issue-form body into heading label -> raw section text. */
export function parseIssueBody(body) {
  if (typeof body !== 'string') return {};
  const sections = {};
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  let currentLabel = null;
  let buffer = [];
  const flush = () => {
    if (currentLabel !== null) {
      sections[currentLabel] = buffer.join('\n').trim();
    }
    buffer = [];
  };
  for (const line of lines) {
    const match = /^###\s+(.+?)\s*$/.exec(line);
    if (match) {
      flush();
      currentLabel = match[1];
    } else if (currentLabel !== null) {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

/** Parse GitHub checkbox sections (`- [x] label`). Returns checked and unchecked labels. */
export function parseCheckboxes(section) {
  const checked = [];
  const unchecked = [];
  if (typeof section !== 'string') return { checked, unchecked };
  for (const line of section.replace(/\r\n/g, '\n').split('\n')) {
    const match = /^\s*[-*]\s+\[([ xX])\]\s*(.+?)\s*$/.exec(line);
    if (!match) continue;
    const label = match[2];
    if (match[1].toLowerCase() === 'x') checked.push(label);
    else unchecked.push(label);
  }
  return { checked, unchecked };
}

function normalizeUrlKey(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return `${u.hostname.toLowerCase()}${u.pathname.replace(/\.git$/i, '').replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    return null;
  }
}

function isPrivateHost(hostname) {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host === '0.0.0.0' || host === '::1' || host === '[::1]') return true;
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  if (/^169\.254\./.test(host)) return true;
  return false;
}

/** Validate a public HTTPS repo URL. Returns { url, repo, host } or throws Error. */
export function parseRepoUrl(raw) {
  const value = sanitizeText(raw, 300);
  if (!value) throw new Error('Repository URL is required.');
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Repository URL is not a valid URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Repository URL must use https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Repository URL must not contain credentials.');
  }
  if (isPrivateHost(parsed.hostname)) {
    throw new Error('Repository URL must be a public host (no localhost or private IPs).');
  }
  if (value.includes('?') || value.includes('#')) {
    throw new Error('Repository URL must not include a query string or fragment.');
  }
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2) {
    throw new Error('Repository URL must point to a repository (https://host/owner/repo).');
  }
  const owner = segments[0];
  const repoSeg = segments[1].replace(/\.git$/i, '');
  if (!/^[A-Za-z0-9._-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repoSeg)) {
    throw new Error('Repository URL owner/repo contains unsupported characters.');
  }
  const host = parsed.hostname.toLowerCase();
  const repo = host === 'github.com' ? `${owner}/${repoSeg}` : `${host}/${owner}/${repoSeg}`;
  const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/\.git$/i, '');
  const repoUrl = `https://${parsed.hostname}${cleanPath}`;
  return { url: repoUrl, repo, host };
}

export function slugifyId(name) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return slug;
}

function splitList(value) {
  return value
    .split(/[,\n;]/)
    .map((item) => sanitizeText(item, 80))
    .filter(Boolean);
}

function uniqueCaseInsensitive(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Parse and validate an issue-form body against the existing registry.
 * Never mutates existing entries and always sets status to ["UNVERIFIED"].
 */
export function parseSubmission(body, existingEngines = []) {
  const sections = parseIssueBody(body);
  const errors = [];
  const warnings = [];
  const field = (key) => {
    const label = FIELD_LABELS[key];
    return sections[label] ?? '';
  };

  for (const [key, label] of Object.entries(FIELD_LABELS)) {
    if (!(label in sections)) {
      warnings.push(`Expected section "### ${label}" was not found (field: ${key}).`);
    }
  }

  const name = sanitizeText(field('name'), MAX_NAME);
  if (!name) errors.push('Engine Name is required.');
  else if (name.length < 2) errors.push('Engine Name is too short.');

  let repoUrl = '';
  let repo = '';
  try {
    const parsedUrl = parseRepoUrl(field('repoUrl'));
    repoUrl = parsedUrl.url;
    repo = parsedUrl.repo;
  } catch (err) {
    errors.push(err.message);
  }

  const category = sanitizeText(field('category'), 60).toLowerCase();
  if (!category) errors.push('Category is required.');
  else if (!VALID_CATEGORIES.includes(category)) {
    errors.push(`Category "${category}" is not one of: ${VALID_CATEGORIES.join(', ')}.`);
  }

  const license = sanitizeText(field('license'), MAX_LICENSE);
  if (!license) errors.push('License (SPDX) is required.');
  else if (!/^[A-Za-z0-9][A-Za-z0-9 .+()\/-]*$/.test(license)) {
    errors.push('License must be a short SPDX-style identifier (letters, digits, ., +, -, /, parentheses).');
  }

  const backendsRaw = parseCheckboxes(field('backends'));
  const backends = [];
  for (const label of backendsRaw.checked) {
    const candidate = label.trim().toLowerCase();
    if (VALID_BACKENDS.includes(candidate)) backends.push(candidate);
    else warnings.push(`Ignored unknown backend checkbox: ${sanitizeText(label, 60)}`);
  }

  const formatsRaw = uniqueCaseInsensitive(splitList(field('formats')));
  if (formatsRaw.length === 0) errors.push('Weight Formats is required.');
  if (formatsRaw.length > MAX_FORMATS) {
    errors.push(`Too many weight formats (max ${MAX_FORMATS}).`);
  }
  const formats = formatsRaw.slice(0, MAX_FORMATS);
  for (const f of formats) {
    if (f.length > 40) {
      errors.push(`Weight format "${f.slice(0, 20)}…" is too long.`);
      break;
    }
  }

  const caps = parseCheckboxes(field('capabilities'));
  const supportsSpeculative = caps.checked.includes(CAPABILITY_SPECULATIVE);
  const supportsOffload = caps.checked.includes(CAPABILITY_OFFLOAD);
  const flagsOpaque = caps.checked.includes(CAPABILITY_OPAQUE);

  const summary = sanitizeText(field('summary'), MAX_SUMMARY);
  if (!summary) errors.push('Short Factual Summary is required.');
  else if (summary.length < 10) errors.push('Short Factual Summary is too short (min 10 characters).');

  const affinityRaw = uniqueCaseInsensitive(splitList(field('affinity'))).slice(0, MAX_AFFINITY);
  const modelAffinity = affinityRaw.length > 0 ? affinityRaw : ['Universal'];

  const id = slugifyId(name);
  if (name && !/^[a-z0-9][a-z0-9-]{1,48}$/.test(id)) {
    errors.push('Engine Name could not be converted into a valid lowercase hyphenated id.');
  }

  if (existingEngines.length > 0) {
    const existingIds = new Set(
      existingEngines.map((e) => (typeof e?.id === 'string' ? e.id.toLowerCase() : '')).filter(Boolean),
    );
    const existingUrls = new Map();
    for (const eng of existingEngines) {
      if (typeof eng?.repoUrl === 'string') {
        const key = normalizeUrlKey(eng.repoUrl);
        if (key) existingUrls.set(key, eng.id ?? 'unknown');
      }
    }
    if (id && existingIds.has(id)) {
      errors.push(`Duplicate id "${id}": an engine with this id already exists in data/engines.json.`);
    }
    if (repoUrl) {
      const key = normalizeUrlKey(repoUrl);
      if (key && existingUrls.has(key)) {
        errors.push(`Duplicate repoUrl: already listed under id "${existingUrls.get(key)}".`);
      }
    }
  }

  const engine = {
    id,
    name,
    repo,
    repoUrl,
    category,
    status: ['UNVERIFIED'],
    license,
    summary,
    backends: uniqueCaseInsensitive(backends),
    formats,
    defaultMultiplier: 1,
    supportsSpeculative,
    supportsOffload,
    modelAffinity,
  };
  if (flagsOpaque) {
    engine.note = 'Submitter flagged an opaque prebuilt installer or proprietary binaries; audit before unattended use.';
  }

  const ok = errors.length === 0;
  return { ok, errors, warnings, engine, fieldsFound: Object.keys(sections) };
}

export function buildPrBody({ engine, issueNumber, issueTitle, warnings = [] }) {
  const src = issueNumber ? `#${issueNumber}` : 'issue form';
  const titleLine = issueTitle ? sanitizeText(issueTitle, 120) : '';
  const lines = [
    `## New engine submission from ${src}`,
    '',
    'This **draft** PR was generated automatically from a structured GitHub issue form.',
    'It is intentionally a draft: a maintainer must review the public repository, license,',
    'and metadata before merging. The entry starts as `UNVERIFIED` and is never auto-upgraded.',
    '',
    `- Engine: **${engine.name}** (\`${engine.id}\`)`,
    `- Repository: ${engine.repoUrl}`,
    `- Category: \`${engine.category}\``,
    `- License: ${engine.license}`,
    `- Backends: ${engine.backends.length > 0 ? engine.backends.map((b) => `\`${b}\``).join(', ') : '_none selected_'}`,
    `- Formats: ${engine.formats.map((f) => `\`${f}\``).join(', ')}`,
    `- Status: \`${engine.status.join(', ')}\``,
    '',
  ];
  if (titleLine) {
    lines.push(`Source issue title: ${titleLine}`, '');
  }
  lines.push('### Draft entry', '', '```json', JSON.stringify(engine, null, 2), '```', '');
  if (warnings.length > 0) {
    lines.push('### Parser warnings', '', ...warnings.map((w) => `- ${w}`), '');
  }
  lines.push(
    '### Maintainer review checklist',
    '',
    '- [ ] Repository is public and matches the submitted URL.',
    '- [ ] License field matches the repository license.',
    '- [ ] Summary is factual and contains no marketing hype.',
    '- [ ] Backends / formats / capability flags are accurate.',
    '- [ ] `node scripts/validate-engines.mjs` passes (already run by CI).',
    '- [ ] Upgrade to `VERIFIED` only after manual source/code review.',
    '',
    'No auto-merge is configured for this workflow.',
    '',
  );
  return lines.join('\n');
}

export function buildSummary({ ok, errors, warnings, engine }) {
  const lines = ['## Engine submission validation', ''];
  if (ok) {
    lines.push(`✅ Valid submission: **${engine.name}** (\`${engine.id}\`) → \`UNVERIFIED\`.`);
  } else {
    lines.push('❌ Submission could not be validated. Fix the issue form and re-apply the approval label:');
    lines.push('');
    for (const err of errors) lines.push(`- ${err}`);
  }
  if (warnings.length > 0) {
    lines.push('', '### Warnings', '', ...warnings.map((w) => `- ${w}`));
  }
  lines.push('');
  return lines.join('\n');
}

export function writeUpdatedRegistry(dataPath, parsed, engine) {
  const next = {
    ...parsed,
    engines: [...parsed.engines, engine],
  };
  fs.writeFileSync(dataPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

function parseArgs(argv) {
  const args = {
    issueFile: null,
    issueNumber: null,
    issueTitle: null,
    dataPath: path.resolve(process.cwd(), 'data/engines.json'),
    apply: false,
    prBody: null,
    summary: null,
    githubOutput: null,
    failOnInvalid: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${a}`);
      return v;
    };
    if (a === '--issue-file') args.issueFile = next();
    else if (a === '--issue-number') args.issueNumber = next();
    else if (a === '--issue-title') args.issueTitle = next();
    else if (a === '--data') args.dataPath = path.resolve(process.cwd(), next());
    else if (a === '--apply') args.apply = true;
    else if (a === '--pr-body') args.prBody = next();
    else if (a === '--summary') args.summary = next();
    else if (a === '--github-output') args.githubOutput = next();
    else if (a === '--fail-on-invalid') args.failOnInvalid = true;
    else if (a === '--help' || a === '-h') {
      console.log('See header comment in scripts/issue-form-parser.mjs for usage.');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return args;
}

function appendGithubOutput(filePath, outputs) {
  if (!filePath) return;
  const lines = Object.entries(outputs)
    .map(([k, v]) => `${k}=${String(v).replace(/\r?\n/g, ' ')}`)
    .join('\n');
  fs.appendFileSync(filePath, lines + '\n', 'utf8');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.issueFile) {
    console.error('Missing required --issue-file <path>.');
    process.exit(2);
  }
  const body = fs.readFileSync(args.issueFile, 'utf8');
  const registry = JSON.parse(fs.readFileSync(args.dataPath, 'utf8'));
  if (!registry || !Array.isArray(registry.engines)) {
    console.error('Invalid registry: expected an object with an engines array.');
    process.exit(2);
  }
  const result = parseSubmission(body, registry.engines);
  const summaryMd = buildSummary(result);
  const prBody = result.ok
    ? buildPrBody({
        engine: result.engine,
        issueNumber: args.issueNumber,
        issueTitle: args.issueTitle,
        warnings: result.warnings,
      })
    : null;

  if (result.ok && args.apply) {
    writeUpdatedRegistry(args.dataPath, registry, result.engine);
  }
  if (args.prBody) fs.writeFileSync(args.prBody, prBody ?? '', 'utf8');
  if (args.summary) fs.writeFileSync(args.summary, summaryMd, 'utf8');
  if (args.githubOutput) {
    appendGithubOutput(args.githubOutput, {
      valid: result.ok ? 'true' : 'false',
      engine_id: result.ok ? result.engine.id : '',
      engine_name: result.ok ? result.engine.name : '',
    });
  }

  if (result.ok) {
    console.log(`Valid submission: ${result.engine.name} (${result.engine.id})`);
    if (args.prBody) console.log(`Draft PR body written to ${args.prBody}`);
  } else {
    console.error('Submission validation failed:');
    for (const err of result.errors) console.error(`  - ${err}`);
  }
  for (const w of result.warnings) console.log(`warning: ${w}`);
  if (!result.ok && args.failOnInvalid) process.exit(1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err?.stack || String(err));
    process.exit(2);
  });
}
