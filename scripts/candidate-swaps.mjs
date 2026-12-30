#!/usr/bin/env tsx
/**
 * Advisory candidate-swap report for evergreen presets.
 *
 * Reads the curated MODEL/WEIGHT_CLASSES/DIFF_PRESETS data plus the weekly
 * public/live-catalog.json snapshot when present, and prints proposed top
 * OpenRouter / Hugging Face / mainline candidates per weight-class archetype.
 * Never modifies files or applies swaps.
 *
 * Usage:
 *   npm run report:candidates
 *   npm run report:candidates -- --catalog scripts/fixtures/live-catalog.sample.json --top 3
 *   npm run report:candidates -- --json
 */
import fs from 'node:fs';
import path from 'node:path';
import { MODELS, WEIGHT_CLASSES, DIFF_PRESETS } from '../src/data/moeAtlas.ts';
import { buildCandidateReport, formatCandidateReport } from './lib/candidate-report.mjs';

function getArg(name, fallback = null) {
  const idx = process.argv.indexOf(name);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const json = process.argv.includes('--json');
const catalogPath = getArg('--catalog', 'public/live-catalog.json');
const topN = Math.max(1, Number(getArg('--top', '3')) || 3);
const todayArg = getArg('--today');
const today = todayArg ? new Date(`${todayArg}T00:00:00Z`) : new Date();
if (Number.isNaN(today.getTime())) {
  console.error('Invalid --today value; expected YYYY-MM-DD');
  process.exit(2);
}

let catalog = null;
let resolvedCatalogPath = catalogPath;
const absCatalog = path.resolve(process.cwd(), catalogPath);
if (fs.existsSync(absCatalog)) {
  try {
    catalog = JSON.parse(fs.readFileSync(absCatalog, 'utf8'));
    resolvedCatalogPath = path.relative(process.cwd(), absCatalog) || catalogPath;
  } catch (err) {
    console.error(`Failed to parse live catalog at ${catalogPath}: ${err.message}`);
    process.exit(1);
  }
}

const report = buildCandidateReport({
  models: MODELS,
  weightClasses: WEIGHT_CLASSES,
  diffPresets: DIFF_PRESETS,
  catalog,
  today,
  topN,
  catalogPath: resolvedCatalogPath,
});

if (json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(formatCandidateReport(report));
}
