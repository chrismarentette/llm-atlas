#!/usr/bin/env tsx
/**
 * Validate evergreen preset metadata, model IDs, featured pairs, and same-role
 * weight-class pairing rules in src/data/moeAtlas.ts.
 *
 * Usage:
 *   npm run check:presets
 *   npm run check:presets -- --strict-stale
 *   npm run check:presets -- --json
 */
import { MODELS, WEIGHT_CLASSES, DIFF_PRESETS } from '../src/data/moeAtlas.ts';
import { validatePresetData } from './lib/preset-validate.mjs';

const args = process.argv.slice(2);
const json = args.includes('--json');
const strictStale = args.includes('--strict-stale');
const todayIdx = args.indexOf('--today');
const today =
  todayIdx >= 0 && args[todayIdx + 1] ? new Date(`${args[todayIdx + 1]}T00:00:00Z`) : new Date();

if (Number.isNaN(today.getTime())) {
  console.error('Invalid --today value; expected YYYY-MM-DD');
  process.exit(2);
}

const result = validatePresetData(
  { models: MODELS, weightClasses: WEIGHT_CLASSES, diffPresets: DIFF_PRESETS },
  { today }
);
const failed = result.errors.length > 0 || (strictStale && result.warnings.length > 0);

if (json) {
  console.log(JSON.stringify({ ok: !failed, ...result }, null, 2));
} else {
  console.log(
    `Checked ${result.stats.diffPresets} diff preset(s) and ${result.stats.weightClasses} featured pair(s) against ${result.stats.models} curated models (latest review ${result.stats.reviewedAt ?? 'n/a'}).`
  );
  for (const warning of result.warnings) console.warn(`WARN: ${warning}`);
  for (const error of result.errors) console.error(`ERROR: ${error}`);
  if (failed) {
    console.error('Preset validation FAILED.');
  } else {
    console.log(
      `Preset validation passed (${result.warnings.length} stale warning${result.warnings.length === 1 ? '' : 's'}).`
    );
  }
}

process.exit(failed ? 1 : 0);
