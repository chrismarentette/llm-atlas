#!/usr/bin/env node
/**
 * Local veracity spot-check helper for Inference & Model Atlas.
 *
 * Default (CI-safe): read-only validation of data/engines.json,
 * data/veracity.json, and public/live-catalog.json (when present).
 * With --mark-checked: after validations pass, update data/veracity.json's
 * lastCheckedAt timestamp. This does NOT claim facts are verified unless a
 * maintainer has actually done the manual deep-dive sample in docs/VERACITY.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const markChecked = args.has('--mark-checked');
const checkedByIdx = process.argv.indexOf('--checked-by');
const checkedBy = checkedByIdx >= 0 ? process.argv[checkedByIdx + 1] : '';

const errors = [];
const notes = [];

function readJson(relPath, required = true) {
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

function isIsoDate(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

// 1. Registry schema validation (same check as CI).
const validation = spawnSync(process.execPath, [path.join(root, 'scripts/validate-engines.mjs')], {
  cwd: root,
  encoding: 'utf8',
});
if (validation.status !== 0) {
  errors.push(`data/engines.json validation failed:\n${validation.stdout || ''}${validation.stderr || ''}`);
} else {
  notes.push(validation.stdout.trim().split('\n').pop() || 'engines.json valid');
}

// 2. Veracity metadata must be present and well-formed.
const veracity = readJson('data/veracity.json');
if (veracity) {
  if (!isIsoDate(veracity.lastCheckedAt)) errors.push('data/veracity.json: lastCheckedAt must be an ISO timestamp');
  if (typeof veracity.checkedBy !== 'string' || !veracity.checkedBy.trim()) {
    errors.push('data/veracity.json: checkedBy must be a non-empty string');
  }
  if (isIsoDate(veracity.lastCheckedAt)) notes.push(`last veracity checked: ${veracity.lastCheckedAt}`);
}

// 3. Optional static snapshot integrity checks.
const snapshot = readJson('public/live-catalog.json', false);
if (snapshot) {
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
} else {
  notes.push('no public/live-catalog.json present (snapshot checks skipped)');
}

// 4. Optional metadata update only after validation passes.
if (errors.length === 0 && markChecked) {
  const now = new Date().toISOString();
  const next = {
    ...(veracity || {}),
    lastCheckedAt: now,
    checkedBy: checkedBy.trim() || veracity?.checkedBy || 'local maintainer',
  };
  fs.writeFileSync(path.join(root, 'data/veracity.json'), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  notes.push(`updated data/veracity.json lastCheckedAt=${now}`);
}

for (const note of notes) console.log(`PASS: ${note}`);
if (errors.length > 0) {
  for (const err of errors) console.error(`FAIL: ${err}`);
  process.exit(1);
}
console.log('Veracity spot-check automated validation passed. Remember the manual 5-entry deep-dive from docs/VERACITY.md before marking checked.');
