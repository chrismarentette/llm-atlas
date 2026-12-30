import fs from 'node:fs';
import path from 'node:path';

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
        }
      } catch {
        errors.push(`${label}: repoUrl is not a valid URL.`);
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

if (errors.length > 0) {
  console.error('Engine registry validation failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`Validated data/engines.json successfully (${parsed.engines.length} engines).`);
