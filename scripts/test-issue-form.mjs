import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  parseSubmission,
  parseRepoUrl,
  slugifyId,
  buildPrBody,
} from './issue-form-parser.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const fixtures = path.join(here, 'fixtures');
const registry = JSON.parse(fs.readFileSync(path.join(repoRoot, 'data/engines.json'), 'utf8'));
const readFixture = (name) => fs.readFileSync(path.join(fixtures, name), 'utf8');

test('valid issue form produces a conservative UNVERIFIED engine entry', () => {
  const result = parseSubmission(readFixture('issue-valid.md'), registry.engines);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(result.errors, []);
  const { engine } = result;
  assert.equal(engine.id, 'exampleengine');
  assert.equal(engine.name, 'ExampleEngine');
  assert.equal(engine.repo, 'example-org/example-engine');
  assert.equal(engine.repoUrl, 'https://github.com/example-org/example-engine');
  assert.equal(engine.category, 'universal');
  assert.deepEqual(engine.status, ['UNVERIFIED']);
  assert.equal(engine.license, 'MIT');
  assert.deepEqual(engine.backends, ['cuda', 'rocm', 'cpu']);
  assert.deepEqual(engine.formats, ['GGUF', 'safetensors']);
  assert.equal(engine.defaultMultiplier, 1);
  assert.equal(engine.supportsSpeculative, true);
  assert.equal(engine.supportsOffload, true);
  assert.deepEqual(engine.modelAffinity, ['Qwen', 'DeepSeek']);
  assert.equal(engine.note, undefined);
});

test('missing/invalid required fields are rejected with clear errors', () => {
  const result = parseSubmission(readFixture('issue-missing-required.md'), registry.engines);
  assert.equal(result.ok, false);
  const joined = result.errors.join('\n');
  assert.match(joined, /Engine Name is required/);
  assert.match(joined, /Category "not-a-category" is not one of/);
  assert.match(joined, /License \(SPDX\) is required/);
  assert.match(joined, /Weight Formats is required/);
  assert.match(joined, /Short Factual Summary is too short/);
});

test('duplicate id and repoUrl are rejected', () => {
  const result = parseSubmission(readFixture('issue-duplicate.md'), registry.engines);
  assert.equal(result.ok, false);
  const joined = result.errors.join('\n');
  assert.match(joined, /Duplicate id "llama-cpp"/);
  assert.match(joined, /Duplicate repoUrl/);
});

test('non-HTTPS and private URLs are rejected', () => {
  const result = parseSubmission(readFixture('issue-invalid-url.md'), registry.engines);
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /must use https:\/\//);
  assert.throws(() => parseRepoUrl('http://127.0.0.1/private/engine'), /https:\/\//);
  assert.throws(() => parseRepoUrl('https://localhost/a/b'), /public host/);
  assert.throws(() => parseRepoUrl('https://192.168.1.10/a/b'), /public host/);
  assert.throws(() => parseRepoUrl('https://user:pass@github.com/a/b'), /credentials/);
  assert.throws(() => parseRepoUrl('not a url'), /not a valid URL/);
  assert.throws(() => parseRepoUrl('https://github.com/onlyone'), /owner\/repo/);
});

test('sanitization removes HTML, backticks, control chars; opaque flag adds note', () => {
  const result = parseSubmission(readFixture('issue-sanitization.md'), registry.engines);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const { engine } = result;
  assert.equal(engine.id, 'rusty-engine');
  assert.equal(engine.repo, 'codeberg.org/example-org/rusty-engine');
  assert.equal(engine.repoUrl, 'https://codeberg.org/example-org/rusty-engine');
  for (const value of [engine.name, engine.summary, engine.license]) {
    assert.doesNotMatch(value, /[<>`]/);
  }
  assert.match(engine.note, /opaque prebuilt installer/i);
  assert.deepEqual(engine.modelAffinity, ['Strix Halo', 'CPU']);
});

test('slugify produces schema-safe ids', () => {
  assert.equal(slugifyId('  Foo Bar!! 2  '), 'foo-bar-2');
  assert.equal(slugifyId('---'), '');
  assert.ok(slugifyId('A'.repeat(100)).length <= 48);
});

test('draft PR body marks draft + UNVERIFIED and fences JSON safely', () => {
  const result = parseSubmission(readFixture('issue-valid.md'), registry.engines);
  const body = buildPrBody({
    engine: result.engine,
    issueNumber: 42,
    issueTitle: 'Engine: ExampleEngine',
    warnings: result.warnings,
  });
  assert.match(body, /draft/i);
  assert.match(body, /UNVERIFIED/);
  assert.match(body, /#42/);
  assert.match(body, /```json/);
  assert.match(body, /No auto-merge/);
});

test('CLI dry-run applies entry to a temp copy and writes outputs', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-issue-'));
  try {
    const dataPath = path.join(tmp, 'engines.json');
    fs.copyFileSync(path.join(repoRoot, 'data/engines.json'), dataPath);
    const prBodyPath = path.join(tmp, 'pr-body.md');
    const summaryPath = path.join(tmp, 'summary.md');
    const ghOutputPath = path.join(tmp, 'github-output.txt');
    execFileSync(
      process.execPath,
      [
        path.join(here, 'issue-form-parser.mjs'),
        '--issue-file',
        path.join(fixtures, 'issue-valid.md'),
        '--issue-number',
        '7',
        '--data',
        dataPath,
        '--apply',
        '--pr-body',
        prBodyPath,
        '--summary',
        summaryPath,
        '--github-output',
        ghOutputPath,
        '--fail-on-invalid',
      ],
      { cwd: repoRoot, stdio: 'pipe' },
    );
    const updated = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
    assert.equal(updated.engines.length, registry.engines.length + 1);
    const added = updated.engines.at(-1);
    assert.equal(added.id, 'exampleengine');
    assert.deepEqual(added.status, ['UNVERIFIED']);
    const outputs = fs.readFileSync(ghOutputPath, 'utf8');
    assert.match(outputs, /^valid=true$/m);
    assert.match(outputs, /^engine_id=exampleengine$/m);
    assert.match(fs.readFileSync(prBodyPath, 'utf8'), /UNVERIFIED/);
    assert.match(fs.readFileSync(summaryPath, 'utf8'), /Valid submission/);
    // Existing entries must remain untouched.
    assert.deepEqual(updated.engines.slice(0, -1), registry.engines);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI reports invalid form with valid=false and exits non-zero with --fail-on-invalid', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-issue-'));
  try {
    const ghOutputPath = path.join(tmp, 'github-output.txt');
    assert.throws(() =>
      execFileSync(
        process.execPath,
        [
          path.join(here, 'issue-form-parser.mjs'),
          '--issue-file',
          path.join(fixtures, 'issue-duplicate.md'),
          '--github-output',
          ghOutputPath,
          '--fail-on-invalid',
        ],
        { cwd: repoRoot, stdio: 'pipe' },
      ),
    );
    assert.match(fs.readFileSync(ghOutputPath, 'utf8'), /^valid=false$/m);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
