# Data Refresh & Rotating Veracity Spot-Check

The public GitHub Pages site is a **static snapshot**. It refreshes automatically once a week via the scheduled Pages workflow (Sundays 06:17 UTC) by fetching the allowlisted public OpenRouter and Hugging Face catalog endpoints at build time. No API calls are made from visitors' browsers, no secrets are used, and no scheduled job writes commits back to the repository.

The page shows two separate timestamps:

- **Catalog snapshot** — when the weekly workflow last fetched OpenRouter/Hugging Face data (`fetchedAt` in `public/live-catalog.json`).
- **Last veracity checked** — when a local maintainer/agent last ran and recorded the spot-check below (`lastCheckedAt` in `data/veracity.json`). The weekly workflow does **not** update this timestamp; a fresh fetch is not the same as verified facts.

Users who want brand-new data between weekly refreshes can run the full live version locally (`npm install && npm run dev`) or build their own copy; the static site keeps the curated baseline as a fallback if the snapshot is unavailable.

## Unified access metadata & provenance markers

Curated entries carry an orthogonal `access` axis alongside the legacy `openness` field:

- **`local-open`** — open weights that are self-hostable on local/unified hardware.
- **`api-open`** — open-weight models primarily consumed via hosted APIs (still downloadable).
- **`closed-api`** — proprietary cloud APIs with undisclosed or unreleased weights.

Curated entries also record optional `license`, `provider`, `hosting`, `modality`, `contextLength`, and field-level `provenance` (`weights` / `context` / `pricing`) using the markers **curated**, **live**, **disclosed**, **estimate**, **unknown**, and **n/a**. The Master View and Top Lists merge curated rows with live OpenRouter/Hugging Face snapshot rows through the shared `buildUnifiedCatalog` builder, so provenance is visible per row rather than hidden in separate tabs.

Closed/cloud reference entries (Claude, GPT, Gemini, Grok families) are intentionally conservative: undisclosed parameter counts stay `unknown` (displayed as "Undisclosed"), context and pricing are marked `estimate` or `disclosed` based on public vendor announcements, and the note explains what must be re-verified. Do not replace an `unknown`/`estimate` marker with invented specs — update the vendor source and provenance together.

## Local veracity spot-check process (run before data edits/releases and periodically)

## Rotating spot-check (default: offline-safe, read-only)

```bash
npm run veracity:check
npm run veracity:help          # all flags and defaults
```

The default command is safe for CI and offline use: it never modifies files and never makes network requests. It:

1. Validates `data/engines.json` with the same validator used by CI.
2. Validates `data/veracity.json` metadata (`lastCheckedAt`, `checkedBy`, optional `rotation`, optional `history`) and `public/live-catalog.json` snapshot integrity (when present).
3. Deterministically selects the next **1-3 entries** from a rotation pool of **engines** (`data/engines.json`) interleaved with **curated models** (`src/data/moeAtlas.ts`), ordered by id and driven by `rotation.cursor` in `data/veracity.json`.
4. Prints the selected entry ids, linked public source URLs (engines with `repoUrl`), and the next cursor. Curated models currently have no linked remote source URL and are checked against local data/snapshot/model cards instead.

Rotation is a simple persisted cursor modulo the pool size, not a random draw. A default run previews the same next sample until `--mark-checked` advances the cursor.

## Local / agent check process

1. Preview the next rotating sample:
   ```bash
   npm run fetch:live        # optional: refresh public/live-catalog.json first
   npm run veracity:check
   ```
2. For each printed entry, spot-check concrete claims against the local KBs (`data/engines.json`, curated model metadata, weekly snapshot metadata/rows) and the linked public source URL when one exists: parameter/active counts, context, license, quant format, drafter/speculative support, offload support, runtime status. Prefer primary sources (upstream repo/README, model card/config, release notes) over blog posts or social claims. Do not do broad scraping or exhaustive GitHub deep dives; this is a bounded sample.
3. If a claim is wrong or stale, fix the data/source link or mark it unverified in the relevant entry before continuing.
4. Only after steps 1-3 pass, record the check and advance the cursor:
   ```bash
   npm run veracity:check -- --mark-checked --checked-by "<agent or initials>" \
     --result verified --confidence high --notes "brief evidence"
   ```
   This updates `lastCheckedAt`, advances `rotation.cursor`, and appends a record to `history` (capped at the latest 104 runs) containing checked entry ids, source links, result/confidence, timestamp, cursor before/after, next cursor, and notes. Commit that metadata update with any accompanying data fixes, not with the weekly auto-fetch (which does not commit).

## Opt-in lightweight network checks (strict budget)

Network access is **off** by default. Only when explicitly requested with `--network` (or `npm run veracity:check:network`) does the script perform at most **3 lightweight `HEAD` requests per run**, one per selected entry that has a linked `https://` source URL, with an 8-second timeout and no scraping/body parsing. Offline runs remain the default for CI.

```bash
npm run veracity:check -- --network --count 3            # preview HEAD status only
npm run veracity:check -- --network --strict-network     # fail if a HEAD check fails
```

Network outcomes are recorded as `network-reachable` (2xx/3xx) or `warn` with `confidence: low`; a `HEAD` success only shows the link is still live, not that every factual claim is accurate. Use `--result verified --confidence high` only after the local/manual check.

## When to use it opportunistically (patch-mining)

While mining patches/PRs for model or engine updates, run the default preview (`npm run veracity:check`) to see which 1-3 entries are next in rotation. If the patch touches one of those entries (or its linked source), fold that bounded check into the patch work: verify the claims while you already have the source open, fix any stale fields, and record the run with `--mark-checked` plus a short note. If the patch does not touch the rotating sample, leave the cursor untouched; the weekly cadence still progresses it whenever a maintainer runs the process.

## `data/veracity.json` schema (backward compatible)

Core fields remain `lastCheckedAt`, `checkedBy`, `method`, `scope`, and `notes`. New optional fields are additive; older files without them still validate, and the UI keeps reading `lastCheckedAt` only.

- `rotation`: `{ "cursor": <non-negative integer>, "entriesPerRun": <1-3>, "updatedAt"?: <ISO timestamp> }`
- `history`: array of records `{ checkedAt, checkedBy, method, result, confidence, network, networkChecks, cursorBefore, cursorAfter, nextCursor, entries, notes? }`, where each `entries[]` item has `{ id, kind, refId, name, sourceUrl, result, confidence, checks, claims, httpStatus?, error?, note? }`. `sourceUrl` is an `https://` URL or `null` for entries without a linked remote source.

## Weekly Action and CI behavior

- `.github/workflows/pages.yml` stays read-only (`permissions: contents: read`) and runs on its weekly schedule: one OpenRouter + three Hugging Face public GET requests, then `npm run veracity:check` (offline/read-only, no `--mark-checked`, no `--network`) before `npm run build:pages`. It never writes to `data/veracity.json` or commits back.
- CI validation (`validate-engines.yml`) runs `node scripts/validate-engines.mjs`, `npm run lint`, and `npm run build:pages`. Local tests live under `tests/` (`npm run test:veracity`).
- GitHub may delay scheduled runs at peak times and may disable scheduled workflows after 60 days of repository inactivity; use **Actions → Deploy GitHub Pages → Run workflow** to trigger a refresh manually if needed.
