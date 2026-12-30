/**
 * Fetch the allowlisted public OpenRouter + Hugging Face catalog once and write
 * a static snapshot consumed by the GitHub Pages build.
 *
 * Weekly GitHub Actions cadence keeps this snapshot fresh without giving the
 * static site a live backend or making API calls from visitors' browsers.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildLiveCatalogSnapshot } from '../server';

async function main(): Promise<void> {
  const payload = await buildLiveCatalogSnapshot();
  const okSources = [payload.sources.openrouter.ok, payload.sources.huggingface.ok].filter(Boolean).length;

  if (okSources === 0) {
    console.error('Live snapshot failed: both OpenRouter and Hugging Face sources are unreachable; keeping previous Pages deployment.');
    process.exit(1);
  }

  const outDir = path.resolve(process.cwd(), 'public');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'live-catalog.json');
  fs.writeFileSync(outFile, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  console.log(
    `Wrote ${path.relative(process.cwd(), outFile)}: fetchedAt=${payload.fetchedAt} ` +
      `openrouter=${payload.sources.openrouter.ok ? payload.sources.openrouter.count : 'FAILED'} ` +
      `huggingface=${payload.sources.huggingface.ok ? payload.sources.huggingface.count : 'FAILED'}`
  );
}

main().catch((err) => {
  console.error('Live snapshot fetch failed:', err);
  process.exit(1);
});
