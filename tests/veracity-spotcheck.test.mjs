import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  MAX_NETWORK_CHECKS,
  buildPool,
  parseCuratedModels,
  run,
  selectSample,
} from '../scripts/veracity-spotcheck.mjs';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testsDir, '..');
const fixtureRoot = path.join(testsDir, 'fixtures/veracity-rotation');
const scriptPath = path.join(repoRoot, 'scripts/veracity-spotcheck.mjs');

function makeTempFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-atlas-veracity-'));
  fs.cpSync(fixtureRoot, dir, { recursive: true });
  return dir;
}

test('parseCuratedModels + buildPool interleaves engines and models deterministically', () => {
  const engines = JSON.parse(fs.readFileSync(path.join(fixtureRoot, 'data/engines.json'), 'utf8'));
  const models = parseCuratedModels(fixtureRoot);
  assert.equal(models.length, 2);
  const pool = buildPool(engines, models);
  assert.deepEqual(
    pool.map((e) => e.id),
    ['engine:alpha', 'model:m-eta', 'engine:bravo', 'model:m-theta', 'engine:charlie', 'engine:delta']
  );
  const again = buildPool(engines, models);
  assert.deepEqual(pool, again);
});

test('selectSample advances and wraps deterministically', () => {
  const pool = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  assert.deepEqual(selectSample(pool, 0, 2), { selected: [{ id: 'a' }, { id: 'b' }], nextCursor: 2 });
  assert.deepEqual(selectSample(pool, 3, 3), {
    selected: [{ id: 'd' }, { id: 'a' }, { id: 'b' }],
    nextCursor: 2,
  });
});

test('default run is offline-safe, read-only, and supports legacy veracity schema', async () => {
  const dir = makeTempFixture();
  const before = fs.readFileSync(path.join(dir, 'data/veracity.json'), 'utf8');
  let fetchCalls = 0;
  const result = await run(['--root', dir, '--count', '2', '--json'], {
    fetchImpl: async () => {
      fetchCalls++;
      throw new Error('network must not be called without --network');
    },
  });
  assert.equal(result.code, 0);
  assert.equal(fetchCalls, 0);
  assert.equal(result.json.wrote, false);
  assert.equal(result.json.entries.length, 2);
  assert.deepEqual(
    result.json.entries.map((e) => e.id),
    ['engine:alpha', 'model:m-eta']
  );
  assert.equal(result.json.rotation.cursorBefore, 0);
  assert.equal(result.json.rotation.nextCursor, 2);
  assert.equal(fs.readFileSync(path.join(dir, 'data/veracity.json'), 'utf8'), before);
});

test('deterministic rotation repeats identically before --mark-checked', async () => {
  const dir = makeTempFixture();
  const a = await run(['--root', dir, '--count', '3', '--json']);
  const b = await run(['--root', dir, '--count', '3', '--json']);
  assert.deepEqual(
    a.json.entries.map((e) => e.id),
    b.json.entries.map((e) => e.id)
  );
  assert.equal(a.json.rotation.nextCursor, 3);
  assert.equal(b.json.rotation.cursorBefore, 0);
});

test('--mark-checked records entries, timestamps, next cursor, and history while keeping legacy fields', async () => {
  const dir = makeTempFixture();
  const fixed = '2026-12-30T12:00:00.000Z';
  const first = await run([
    '--root',
    dir,
    '--count',
    '2',
    '--mark-checked',
    '--checked-by',
    'fixture-agent',
    '--result',
    'verified',
    '--confidence',
    'high',
    '--notes',
    'checked against local KBs',
    '--now',
    fixed,
    '--json',
  ]);
  assert.equal(first.code, 0);
  let saved = JSON.parse(fs.readFileSync(path.join(dir, 'data/veracity.json'), 'utf8'));
  assert.equal(saved.lastCheckedAt, fixed);
  assert.equal(saved.checkedBy, 'fixture-agent');
  // legacy fields preserved
  assert.equal(saved.method, 'legacy manual spot-check');
  assert.equal(saved.scope, 'legacy schema without rotation or history fields');
  assert.equal(saved.rotation.cursor, 2);
  assert.equal(saved.rotation.entriesPerRun, 2);
  assert.equal(saved.history.length, 1);
  const rec = saved.history[0];
  assert.equal(rec.checkedAt, fixed);
  assert.equal(rec.nextCursor, 2);
  assert.equal(rec.cursorBefore, 0);
  assert.equal(rec.cursorAfter, 2);
  assert.equal(rec.result, 'verified');
  assert.equal(rec.confidence, 'high');
  assert.equal(rec.notes, 'checked against local KBs');
  assert.deepEqual(
    rec.entries.map((e) => [e.id, e.sourceUrl, e.result, e.confidence]),
    [
      ['engine:alpha', 'https://github.com/example/alpha', 'verified', 'high'],
      ['model:m-eta', null, 'verified', 'high'],
    ]
  );

  // Second marked run advances cursor and appends history.
  const second = await run([
    '--root',
    dir,
    '--count',
    '2',
    '--mark-checked',
    '--checked-by',
    'fixture-agent',
    '--now',
    '2026-12-31T12:00:00.000Z',
    '--json',
  ]);
  assert.equal(second.code, 0);
  assert.deepEqual(
    second.json.entries.map((e) => e.id),
    ['engine:bravo', 'model:m-theta']
  );
  saved = JSON.parse(fs.readFileSync(path.join(dir, 'data/veracity.json'), 'utf8'));
  assert.equal(saved.lastCheckedAt, '2026-12-31T12:00:00.000Z');
  assert.equal(saved.rotation.cursor, 4);
  assert.equal(saved.history.length, 2);
  assert.equal(saved.history[1].nextCursor, 4);

  // Written metadata still validates read-only.
  const validate = await run(['--root', dir, '--json']);
  assert.equal(validate.code, 0);
});

test('--network performs bounded HEAD checks only for linked https entries', async () => {
  const dir = makeTempFixture();
  const calls = [];
  const result = await run(
    [
      '--root',
      dir,
      '--count',
      '3',
      '--network',
      '--mark-checked',
      '--checked-by',
      'net-test',
      '--now',
      '2026-12-30T12:00:00.000Z',
      '--json',
    ],
    {
      fetchImpl: async (url, opts) => {
        calls.push({ url, method: opts.method });
        return { status: 200 };
      },
    }
  );
  assert.equal(result.code, 0);
  assert.ok(calls.length <= MAX_NETWORK_CHECKS);
  assert.equal(calls.length, 2); // engine:alpha + engine:bravo; model:m-eta has no linked URL
  assert.ok(calls.every((c) => c.method === 'HEAD'));
  assert.equal(result.json.network.attempts, 2);
  const byId = Object.fromEntries(result.json.entries.map((e) => [e.id, e]));
  assert.equal(byId['engine:alpha'].result, 'network-reachable');
  assert.equal(byId['engine:alpha'].httpStatus, 200);
  assert.equal(byId['model:m-eta'].result, 'local-check');
  assert.equal(byId['model:m-eta'].note, 'no-linked-public-source-url');
});

test('failed network HEAD records warn/low and --strict-network fails', async () => {
  const dir = makeTempFixture();
  const result = await run(
    ['--root', dir, '--count', '1', '--network', '--strict-network', '--json'],
    {
      fetchImpl: async () => ({ status: 404 }),
    }
  );
  assert.equal(result.code, 1);
  assert.equal(result.json.entries[0].result, 'warn');
  assert.equal(result.json.entries[0].confidence, 'low');
  assert.equal(result.json.entries[0].httpStatus, 404);
  assert.ok(result.json.errors.some((e) => e.includes('strict-network')));
});

test('CLI --help and subprocess --mark-checked work end to end', () => {
  const help = spawnSync(process.execPath, [scriptPath, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--mark-checked/);
  assert.match(help.stdout, /--network/);

  const dir = makeTempFixture();
  const runResult = spawnSync(
    process.execPath,
    [scriptPath, '--root', dir, '--count', '1', '--mark-checked', '--checked-by', 'subprocess-test', '--now', '2026-12-30T12:00:00.000Z'],
    { encoding: 'utf8' }
  );
  assert.equal(runResult.status, 0, runResult.stderr + runResult.stdout);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'data/veracity.json'), 'utf8'));
  assert.equal(saved.history.length, 1);
  assert.equal(saved.history[0].entries[0].id, 'engine:alpha');
});
