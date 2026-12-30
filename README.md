<h1 align="center">Inference &amp; Model Atlas</h1>

<p align="center">
  <a href="https://chrismarentette.github.io/llm-atlas/"><strong>🌐 Open Live Atlas</strong></a>
</p>

<p align="center">
  Compare open-weight &amp; API LLM architectures, quantization VRAM, KV-cache memory, decode/prefill speeds, speculative drafters, and 51 community inference engines — right in your browser.
</p>

<p align="center">
  <a href="./LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-0F172A?style=flat-square" /></a>
  <img alt="Version 1.1.2" src="https://img.shields.io/badge/Version-1.1.2-1E3A8A?style=flat-square" />
  <img alt="51 Engines" src="https://img.shields.io/badge/Engines-51%20Listed-047857?style=flat-square" />
  <img alt="Single HTML Ready" src="https://img.shields.io/badge/Offline-Single%20HTML-B45309?style=flat-square" />
</p>

---

## How to Open the Atlas

1. **Open the live web page (easiest — zero downloads):**
   **👉 <a href="https://chrismarentette.github.io/llm-atlas/">https://chrismarentette.github.io/llm-atlas/</a>**
2. **Take it home as one offline file (Windows, Mac, Linux — zero installs):**
   Open **<a href="https://github.com/chrismarentette/llm-atlas/releases/latest">Releases</a>** on the right side of this page, download **`inference-and-model-atlas.html`**, and double-click it to open in any browser.
3. **Run the full live version locally (adds live OpenRouter / Hugging Face / GitHub syncing):**
   Requires Node.js 20+:
   ```bash
   npm install
   npm run dev
   ```
   Then open `http://localhost:3000`.

<p align="center">
  <a href="https://chrismarentette.github.io/llm-atlas/"><img src="./docs/assets/atlas-banner.jpg" alt="Inference and Model Atlas illustration" width="88%" /></a>
</p>

---

## What You Can Do Inside

- **Master View** — Unified local-open, API-open, and closed-cloud catalog with facets for access (Local/Open/Closed), family, weight class/modality, collapsible access sections, row drill-down, and field-level provenance markers. Merges curated entries with live snapshot rows instead of siloing them.
- **Architecture Map** — Explore sparse MoEs, dense, hybrid linear/SSM, and API models visually. Edit or replace the curated list anytime.
- **Peer Compare** — Side-by-side comparisons grouped by true weight class, with custom browser-saved presets.
- **Convergence &amp; Drafters Matrix** — Compare architectural traits plus **MTP, DFlash/DFlash2, DSpark, EAGLE-3, Medusa**, draft models, and N-gram lookup.
- **Multi-Family Lineages** — Track **Qwen**, **DeepSeek**, **Mistral**, **GLM**, and **Kimi** evolution over time.
- **VRAM, KV-Cache &amp; Speed Lab** — Estimate 7-quant footprints, KV-cache precision (`FP16`/`FP8`/`Q8_0`/`Q4_0`), quality retention, prefill/TTFT, and decode tok/s across 11 hardware profiles + your own custom rigs.
- **51-Engine Directory (`data/engines.json`)** — Open, MIT-licensed catalog of local and serving inference engines, from `llama.cpp` to niche community builds.
- **Backup &amp; Restore** — Export or import all your custom presets, rigs, and curated list as a single JSON file.
- **Light / Dark / System Theme** — Restrained editorial dark mode using tokenized CSS variables, with a persisted three-state header toggle (see [`docs/THEME.md`](./docs/THEME.md)).

> *GitHub Pages and the single-file HTML run 100% locally in your browser with zero tracking. Live OpenRouter, Hugging Face, `config.json`, GitHub Releases, and the opt-in Engine Radar activate when running the local Node server.*

---

### Evergreen Preset Pairings

Curated diff presets and weight-class featured pairs carry `archetype`, `reviewedAt`, `reviewCadenceDays`, and a `same-role-weight-class` pairing intent. The Compare view shows the reviewed date and warns when a preset is past its ~90-day cadence. Validate with `npm run check:presets` / `npm run test:presets`; generate an advisory per-archetype swap shortlist from the weekly snapshot with `npm run report:candidates` (never auto-applies). See [`docs/PRESETS.md`](./docs/PRESETS.md).

---

## Add an Inference Engine

The engine list lives in [`data/engines.json`](./data/engines.json).

- **No code required:** Go to **Issues → New Issue → Submit Inference Engine**.
- **Edit directly:** Open a Pull Request editing `data/engines.json` following [`CONTRIBUTING.md`](./CONTRIBUTING.md). New entries always start as `UNVERIFIED` and are automatically validated.

### How Issue Submissions Become Draft PRs

1. A contributor fills in the structured **Submit Inference Engine** issue form (`.github/ISSUE_TEMPLATE/submit-engine.yml`). The issue is labeled `engine-submission`.
2. A maintainer reviews the submission and applies the **`engine-approved`** label. Only issues carrying **both** `engine-submission` and `engine-approved` trigger the automation.
3. The [`Engine Submission PR`](./.github/workflows/engine-submission.yml) workflow parses the form (`scripts/issue-form-parser.mjs`), validates required fields, `https://` public repo URL, license, category, backends/formats, and duplicate `id`/`repoUrl` against `data/engines.json`, strips HTML/backticks/control characters, then appends a new entry with `"status": ["UNVERIFIED"]`.
4. It validates the updated registry, opens a **draft** pull request on branch `engine-submission/issue-<number>`, and comments the result on the issue. Invalid submissions are rejected with a comment and no PR is opened.
5. **A human maintainer must review and merge the draft PR** (CODEOWNERS routes `data/engines.json`, `scripts/`, and `.github/` to the repo owner). The workflow uses least-privilege `GITHUB_TOKEN` permissions, has **no auto-merge**, **never upgrades `VERIFIED`**, and writes no secrets or private links.

> The `validate` workflow remains the required check. It validates the registry schema, duplicate IDs/repo URLs/repos, URL format, runs the submission parser tests, type-checks, and builds the static Pages bundle. Because GitHub suppresses `pull_request` workflow runs for PRs opened with `GITHUB_TOKEN`, the submission workflow also runs the same registry validation + tests before creating the draft PR; a maintainer can re-run validation on the PR if desired. Local dry-run: `node scripts/issue-form-parser.mjs --issue-file <fixture.md>` (no GitHub writes) and `npm run test:submission`.

---

### Data Refresh & Veracity Timestamps

The GitHub Pages site is a **static snapshot** that refreshes automatically **weekly** (Sundays 06:17 UTC) via a lightweight scheduled Action: one OpenRouter + three Hugging Face public read-only requests, no secrets, no visitor API calls, and no commits written back. The page shows both **Catalog snapshot** (`fetchedAt`) and **Last veracity checked** (`data/veracity.json`); a fresh fetch is not treated as proof that facts are verified. See [`docs/VERACITY.md`](./docs/VERACITY.md) for the offline-safe rotating spot-check (`npm run veracity:check`, `npm run veracity:help`), its deterministic 1-3 entry cursor/history, optional bounded `--network` HEAD checks, and `--mark-checked` recording process. Users who want on-demand data can run the local Node server; maintainers can still push/merge updates or manually trigger the Pages workflow at any time. PR/issue updates merged to `main` still deploy immediately via the same Pages workflow; optional future automation for logical PR additions is a separate enhancement and not required for the weekly refresh.

<details>
<summary><strong>For Repo Owners: Turn on the Live Link &amp; Downloadable HTML</strong></summary>

1. **Live Web Page (GitHub Pages):**
   - Go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
   - After ~1 minute, GitHub gives you your live URL (`https://<your-username>.github.io/<repo-name>/`).
   - Paste that URL into the **About** box (gear icon on the right side of the repo) and optionally swap it into the top of this README so clicking the button or banner opens the Atlas directly.
2. **Downloadable Single HTML File (Releases):**
   - Open **Actions → Build Single-File Offline HTML → Run workflow** (or push a version tag like `v1.0.0`).
   - GitHub builds and attaches `inference-and-model-atlas.html` automatically.
3. **Optional Branch Protection:**
   - GitHub's "main branch isn't protected" notice is just a friendly reminder. For a simple solo/community setup, go to **Settings → Branches → Add branch ruleset**, target `main`, and check **Require a pull request before merging** + **Require status checks** (`validate`).

</details>

<details>
<summary><strong>For Developers: Build Commands &amp; Rate Limits</strong></summary>

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local Express API proxy + Vite frontend on port 3000 |
| `npm run build` | Standard production frontend bundle (`dist/`) |
| `npm run build:pages` | Static relative-path build for GitHub Pages (`dist/`) |
| `npm run build:singlefile` | Self-contained offline HTML (`dist-single/inference-and-model-atlas.html`) |
| `npm run validate:engines` | Validates `data/engines.json` schema, IDs, enums, duplicate ids/repos, and `https://` URLs; add `--check-urls=5` for an opt-in reachability sample |
| `npm run test:submission` | Local dry-run tests for the issue-form parser/fixtures (`node --test`) |
| `npm run check:presets` | Validates evergreen preset/featured-pair IDs, review metadata, and same-role weight-class pairing (`--strict-stale` fails on >90d reviews) |
| `npm run report:candidates` | Advisory weekly candidate-swap report per archetype from `public/live-catalog.json` + curated models (no auto-apply) |
| `npm run test:presets` | Fixture tests for preset validation rules and candidate report |
| `npm run lint` | TypeScript check (`tsc --noEmit`) |

**No GitHub token required:** The local server caches OpenRouter/Hugging Face (10 min) and GitHub endpoints (30 min), deduplicates concurrent requests, enforces refresh cooldowns (60 s / 5 min), and pauses automatically on `403`/`429` or `X-RateLimit-Remaining: 0`. If you ever self-host at high traffic, copy `.env.example` to `.env` and set an optional read-only public-access `GITHUB_TOKEN` (server-side only).

</details>

<details>
<summary><strong>Project Ethics, Security &amp; Versioning</strong></summary>

- **[Code of Conduct &amp; Data Ethics](./CODE_OF_CONDUCT.md)** — Public sources only, honest estimates vs. measured numbers, credit original repos, and no hidden telemetry.
- **[Security Policy](./SECURITY.md)** — No remote code execution, no client secrets, private vulnerability reporting.
- **[Changelog &amp; Versioning](./CHANGELOG.md)** — Simple `MAJOR.MINOR.PATCH` guide (currently `v1.1.2`).
- **[MIT License](./LICENSE)** — Free to use, share, and modify with attribution.

</details>
