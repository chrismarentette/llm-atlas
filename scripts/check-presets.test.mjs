import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_REVIEW_CADENCE_DAYS, daysSince, isStale, validatePresetData } from './lib/preset-validate.mjs';
import {
  buildCandidateReport,
  classifyCandidateArchetype,
  extractParamsB,
  formatCandidateReport,
  getLiveModelParamsB,
} from './lib/candidate-report.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixturesDir = path.join(root, 'scripts/fixtures');
const readFixture = (rel) => JSON.parse(fs.readFileSync(path.join(fixturesDir, rel), 'utf8'));
const fixedToday = new Date('2026-12-30T00:00:00Z');

test('valid fixture passes preset validation', () => {
  const data = readFixture('presets/valid-data.json');
  const result = validatePresetData(data, { today: fixedToday });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.stats.diffPresets, 2);
  assert.equal(result.stats.weightClasses, 2);
  assert.equal(result.stats.reviewedAt, '2026-12-30');
});

test('invalid fixture reports missing model ids, bad metadata, duplicates, and cross-class pairs', () => {
  const data = readFixture('presets/invalid-data.json');
  const result = validatePresetData(data, { today: fixedToday });
  const all = result.errors.join('\n');
  assert.match(all, /featuredPair model "missing-model" does not exist in MODELS/);
  assert.match(all, /reviewedAt must be an ISO date/);
  assert.match(all, /reviewCadenceDays must be a positive number/);
  assert.match(all, /pairingIntent must be "same-role-weight-class"/);
  assert.match(all, /not in the same weight class/);
  assert.match(all, /missing archetype/);
  assert.match(all, /duplicate preset id/);
});

test('stale fixture emits warnings but not errors', () => {
  const data = readFixture('presets/stale-data.json');
  const result = validatePresetData(data, { today: fixedToday });
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 2);
  assert.match(result.warnings.join('\n'), /stale/);
});

test('isStale honors cadence default and boundary', () => {
  assert.equal(DEFAULT_REVIEW_CADENCE_DAYS, 90);
  assert.equal(daysSince('2026-09-01', fixedToday), 120);
  assert.equal(isStale('2026-10-01', 90, fixedToday), false); // exactly 90 days
  assert.equal(isStale('2026-09-30', 90, fixedToday), true); // 91 days
  assert.equal(isStale('2026-10-01', 120, fixedToday), false);
  assert.equal(isStale('2026-01-01', 120, fixedToday), true);
});

test('param extraction and weight-class classification work from live fields or names', () => {
  assert.equal(extractParamsB('Qwen3-235B-A22B'), 235);
  assert.equal(extractParamsB('Mystery 2.4T flagship'), 2400);
  assert.equal(extractParamsB('no params here'), null);
  assert.equal(getLiveModelParamsB({ name: 'Fallback-44B', inferredParamsB: null }), 44);

  const data = readFixture('presets/valid-data.json');
  assert.equal(classifyCandidateArchetype(33, data.weightClasses, data.models), 'compact');
  assert.equal(classifyCandidateArchetype(110, data.weightClasses, data.models), 'mid-flash');
  assert.equal(classifyCandidateArchetype(900, data.weightClasses, data.models), null);
});

test('candidate report proposes snapshot candidates per archetype without curated duplicates', () => {
  const data = readFixture('presets/valid-data.json');
  const catalog = readFixture('live-catalog.sample.json');
  const report = buildCandidateReport({
    models: data.models,
    weightClasses: data.weightClasses,
    diffPresets: data.diffPresets,
    catalog,
    today: fixedToday,
    topN: 3,
    catalogPath: 'scripts/fixtures/live-catalog.sample.json',
  });
  assert.equal(report.advisoryOnly, true);
  assert.equal(report.catalog.present, true);
  assert.equal(report.catalog.fetchedAt, '2026-12-27T06:17:00.000Z');

  const compact = report.archetypes.find((a) => a.id === 'compact');
  const mid = report.archetypes.find((a) => a.id === 'mid-flash');
  assert.equal(compact.candidates.openrouter.length, 1);
  assert.equal(compact.candidates.openrouter[0].id, 'vendor/candidate-33b');
  assert.equal(compact.candidates.huggingface.length, 1);
  assert.equal(compact.candidates.huggingface[0].id, 'vendor/candidate-hf-34b');
  assert.equal(mid.candidates.openrouter.length, 1);
  assert.equal(mid.candidates.openrouter[0].id, 'vendor/mid-flash-110b');
  assert.equal(mid.candidates.huggingface.length, 0);
  // Curated alpha-model must not be proposed as a swap candidate.
  assert.ok(
    !compact.candidates.openrouter.concat(compact.candidates.huggingface).some((m) => m.id.includes('alpha-model'))
  );
  assert.deepEqual(compact.candidates.mainline.map((m) => m.id).sort(), []);

  const text = formatCandidateReport(report);
  assert.match(text, /advisory only/);
  assert.match(text, /vendor\/candidate-33b/);
  assert.match(text, /vendor\/candidate-hf-34b/);
  assert.match(text, /vendor\/mid-flash-110b/);
});

test('candidate report handles missing snapshot with curated mainline alternates only', () => {
  const data = readFixture('presets/valid-data.json');
  const report = buildCandidateReport({
    models: data.models,
    weightClasses: data.weightClasses,
    diffPresets: data.diffPresets,
    catalog: null,
    today: fixedToday,
  });
  assert.equal(report.catalog.present, false);
  const compact = report.archetypes.find((a) => a.id === 'compact');
  assert.deepEqual(compact.candidates.openrouter, []);
  assert.deepEqual(compact.candidates.huggingface, []);
  assert.deepEqual(compact.candidates.mainline, []);
  const text = formatCandidateReport(report);
  assert.match(text, /not found/);
});
