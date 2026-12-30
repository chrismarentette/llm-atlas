# Data Refresh & Local Veracity Spot-Check

The public GitHub Pages site is a **static snapshot**. It refreshes automatically once a week via the scheduled Pages workflow (Sundays 06:17 UTC) by fetching the allowlisted public OpenRouter and Hugging Face catalog endpoints at build time. No API calls are made from visitors' browsers, no secrets are used, and no scheduled job writes commits back to the repository.

The page shows two separate timestamps:

- **Catalog snapshot** — when the weekly workflow last fetched OpenRouter/Hugging Face data (`fetchedAt` in `public/live-catalog.json`).
- **Last veracity checked** — when a local maintainer/agent last ran the spot-check below (`lastCheckedAt` in `data/veracity.json`). The weekly workflow does **not** update this timestamp; a fresh fetch is not the same as verified facts.

Users who want brand-new data between weekly refreshes can run the full live version locally (`npm install && npm run dev`) or build their own copy; the static site keeps the curated baseline as a fallback if the snapshot is unavailable.

## Unified access metadata & provenance markers

Curated entries carry an orthogonal `access` axis alongside the legacy `openness` field:

- **`local-open`** — open weights that are self-hostable on local/unified hardware.
- **`api-open`** — open-weight models primarily consumed via hosted APIs (still downloadable).
- **`closed-api`** — proprietary cloud APIs with undisclosed or unreleased weights.

Curated entries also record optional `license`, `provider`, `hosting`, `modality`, `contextLength`, and field-level `provenance` (`weights` / `context` / `pricing`) using the markers **curated**, **live**, **disclosed**, **estimate**, **unknown**, and **n/a**. The Master View and Top Lists merge curated rows with live OpenRouter/Hugging Face snapshot rows through the shared `buildUnifiedCatalog` builder, so provenance is visible per row rather than hidden in separate tabs.

Closed/cloud reference entries (Claude, GPT, Gemini, Grok families) are intentionally conservative: undisclosed parameter counts stay `unknown` (displayed as "Undisclosed"), context and pricing are marked `estimate` or `disclosed` based on public vendor announcements, and the note explains what must be re-verified. Do not replace an `unknown`/`estimate` marker with invented specs — update the vendor source and provenance together.

## Local veracity spot-check process (run before data edits/releases and periodically)

1. Run the automated checks:
   ```bash
   npm run fetch:live        # optional: refresh public/live-catalog.json first
   npm run veracity:check    # validates engines.json, veracity metadata, and snapshot integrity
   ```
2. Do a short **manual deep-dive sample** (spot-check, not exhaustive): pick 5 entries across inference engines, curated models, and drafters; open the linked primary source (upstream GitHub repo/README, Hugging Face config.json/model card, or release notes) and verify concrete claims such as parameter/active counts, context length, license, quantization format, drafter type, and runtime status. Prefer primary sources over blog posts or social claims.
3. If a claim is wrong or stale, fix the data/source link or mark it unverified in the relevant entry before continuing.
4. Only after steps 1–3 pass, record the check timestamp:
   ```bash
   npm run veracity:check -- --mark-checked --checked-by "<agent or initials>"
   ```
   This updates `data/veracity.json` (`lastCheckedAt`), which is displayed on the page. Commit that metadata update with the accompanying data fixes (not with the weekly auto-fetch, which does not commit).
5. In CI, `npm run veracity:check` is safe and read-only: it validates metadata and snapshot structure without modifying files.

The scheduled job is intentionally lightweight: one workflow run per week, one OpenRouter + three Hugging Face public GET requests, with timeouts and a single concurrency group. GitHub may delay scheduled runs at peak times and may disable scheduled workflows after 60 days of repository inactivity; use **Actions → Deploy GitHub Pages → Run workflow** to trigger a refresh manually if needed.
