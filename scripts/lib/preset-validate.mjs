/**
 * Pure preset-validation rules shared by scripts/check-presets.mjs and tests.
 * No TypeScript imports here so node:test can import this module directly.
 */

export const DEFAULT_REVIEW_CADENCE_DAYS = 90;
export const PAIRING_INTENT = 'same-role-weight-class';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  if (new Date(ms).toISOString().slice(0, 10) !== value) return null;
  return ms;
}

export function daysSince(reviewedAt, today = new Date()) {
  const ms = parseIsoDate(reviewedAt);
  if (ms === null) return null;
  const todayMs = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.max(0, Math.floor((todayMs - ms) / 86_400_000));
}

export function isStale(reviewedAt, reviewCadenceDays, today = new Date()) {
  const days = daysSince(reviewedAt, today);
  const cadence =
    typeof reviewCadenceDays === 'number' && reviewCadenceDays > 0
      ? reviewCadenceDays
      : DEFAULT_REVIEW_CADENCE_DAYS;
  return days !== null && days > cadence;
}

function validateFreshnessFields(entry, label, errors, warnings, today) {
  if (typeof entry.archetype !== 'string' || !entry.archetype.trim()) {
    errors.push(`${label}: missing archetype`);
  }
  if (parseIsoDate(entry.reviewedAt) === null) {
    errors.push(`${label}: reviewedAt must be an ISO date (YYYY-MM-DD)`);
  } else if (isStale(entry.reviewedAt, entry.reviewCadenceDays, today)) {
    const days = daysSince(entry.reviewedAt, today);
    warnings.push(
      `${label}: reviewedAt ${entry.reviewedAt} is stale (${days}d since review, cadence ${entry.reviewCadenceDays}d)`
    );
  }
  if (
    typeof entry.reviewCadenceDays !== 'number' ||
    !Number.isFinite(entry.reviewCadenceDays) ||
    entry.reviewCadenceDays <= 0
  ) {
    errors.push(`${label}: reviewCadenceDays must be a positive number`);
  }
  if (entry.pairingIntent !== PAIRING_INTENT) {
    errors.push(`${label}: pairingIntent must be "${PAIRING_INTENT}"`);
  }
}

/**
 * Validate curated model IDs, weight-class archetypes, featured pairs, and
 * diff presets. Returns { errors, warnings, stats }.
 */
export function validatePresetData(data, options = {}) {
  const today = options.today instanceof Date ? options.today : new Date();
  const errors = [];
  const warnings = [];

  if (!data || typeof data !== 'object') {
    return { errors: ['preset data must be an object'], warnings, stats: {} };
  }
  const models = Array.isArray(data.models) ? data.models : [];
  const weightClasses = Array.isArray(data.weightClasses) ? data.weightClasses : [];
  const diffPresets = Array.isArray(data.diffPresets) ? data.diffPresets : [];

  if (models.length === 0) errors.push('models: must be a non-empty array');
  if (weightClasses.length === 0) errors.push('weightClasses: must be a non-empty array');
  if (diffPresets.length === 0) errors.push('diffPresets: must be a non-empty array');

  const modelById = new Map();
  for (const m of models) {
    if (!m || typeof m.id !== 'string' || !m.id.trim()) {
      errors.push('models: entry missing valid id');
      continue;
    }
    if (modelById.has(m.id)) errors.push(`models: duplicate id "${m.id}"`);
    modelById.set(m.id, m);
  }

  const weightClassById = new Map();
  for (const wc of weightClasses) {
    if (!wc || typeof wc.id !== 'string' || !wc.id.trim()) {
      errors.push('weightClasses: entry missing valid id');
      continue;
    }
    if (weightClassById.has(wc.id)) errors.push(`weightClasses: duplicate id "${wc.id}"`);
    weightClassById.set(wc.id, wc);
    const label = `weightClasses[${wc.id}]`;
    if (wc.archetype !== wc.id) {
      errors.push(`${label}: archetype "${wc.archetype}" must equal weight class id "${wc.id}"`);
    }
    validateFreshnessFields(wc, label, errors, warnings, today);

    if (!Array.isArray(wc.featuredPair) || wc.featuredPair.length !== 2) {
      errors.push(`${label}: featuredPair must be a [id, id] tuple`);
      continue;
    }
    const [a, b] = wc.featuredPair;
    if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) {
      errors.push(`${label}: featuredPair ids must be non-empty strings`);
      continue;
    }
    if (a === b) errors.push(`${label}: featuredPair must reference two different models`);
    for (const id of [a, b]) {
      const model = modelById.get(id);
      if (!model) {
        errors.push(`${label}: featuredPair model "${id}" does not exist in MODELS`);
        continue;
      }
      if (model.weightClass !== wc.id) {
        errors.push(
          `${label}: featuredPair model "${id}" has weightClass "${model.weightClass}", expected same archetype "${wc.id}"`
        );
      }
    }
  }

  for (const m of models) {
    if (m && typeof m.id === 'string' && typeof m.weightClass === 'string' && weightClassById.size > 0) {
      if (!weightClassById.has(m.weightClass)) {
        errors.push(`models[${m.id}]: unknown weightClass "${m.weightClass}"`);
      }
    }
  }

  const seenPresetIds = new Set();
  for (let i = 0; i < diffPresets.length; i++) {
    const preset = diffPresets[i];
    if (!preset || typeof preset !== 'object') {
      errors.push(`diffPresets[${i}]: entry must be an object`);
      continue;
    }
    const label = `diffPresets[${i}] (${preset.id ?? 'missing-id'})`;
    if (typeof preset.id !== 'string' || !preset.id.trim()) {
      errors.push(`${label}: missing valid id`);
    } else if (seenPresetIds.has(preset.id)) {
      errors.push(`${label}: duplicate preset id`);
    } else {
      seenPresetIds.add(preset.id);
    }
    if (typeof preset.label !== 'string' || !preset.label.trim()) {
      errors.push(`${label}: label must be a non-empty string`);
    }
    validateFreshnessFields(preset, label, errors, warnings, today);

    if (!weightClassById.has(preset.archetype)) {
      errors.push(`${label}: unknown archetype "${preset.archetype}"`);
    }
    if (!Array.isArray(preset.pair) || preset.pair.length !== 2) {
      errors.push(`${label}: pair must be a [id, id] tuple`);
      continue;
    }
    const [a, b] = preset.pair;
    if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) {
      errors.push(`${label}: pair ids must be non-empty strings`);
      continue;
    }
    if (a === b) errors.push(`${label}: pair must reference two different models`);
    for (const id of [a, b]) {
      const model = modelById.get(id);
      if (!model) {
        errors.push(`${label}: pair model "${id}" does not exist in MODELS`);
        continue;
      }
      if (model.weightClass !== preset.archetype) {
        errors.push(
          `${label}: pair model "${id}" weightClass "${model.weightClass}" does not match preset archetype "${preset.archetype}" (same-role weight-class pairing required)`
        );
      }
    }
    if (modelById.has(a) && modelById.has(b) && modelById.get(a).weightClass !== modelById.get(b).weightClass) {
      errors.push(
        `${label}: pair models "${a}" (${modelById.get(a).weightClass}) and "${b}" (${modelById.get(b).weightClass}) are not in the same weight class`
      );
    }
  }

  return {
    errors,
    warnings,
    stats: {
      models: models.length,
      weightClasses: weightClasses.length,
      diffPresets: diffPresets.length,
      reviewedAt: [...diffPresets, ...weightClasses].map((x) => x?.reviewedAt).filter(Boolean).sort().pop() ?? null,
    },
  };
}
