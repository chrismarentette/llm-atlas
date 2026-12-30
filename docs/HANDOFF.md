# Agent Handoff — Inference and Model Atlas (v1.0.0)

This checklist is written for a local agent with GitHub API / `gh` CLI access (e.g., Hermes) to finish configuring the repository cleanly, verify it locally, and make it effortless for the owner to open and maintain.

---

## 1. Repository Facts (Already Done & Verified)

- **App / Package:** `inference-and-model-atlas` (`package.json` version `1.0.0`, MIT License).
- **Single source of truth for engines:** `data/engines.json` (51 entries, imported directly by `src/data/enginesAndHardware.ts`).
- **Two zero-terminal delivery targets:**
  - `npm run build:pages` → static relative-path build in `dist/` (works on any `github.io/<repo>/` URL).
  - `npm run build:singlefile` → single self-contained offline HTML at `dist-single/inference-and-model-atlas.html` (~807 KB; works via `file://` on Windows, macOS, Linux).
  - Static/offline builds set `VITE_STATIC_BUILD=true`, skipping `/api/*` proxy requests cleanly with zero console errors.
- **Full local/server mode:** `npm run dev` (`tsx server.ts`, port 3000) adds live proxies with caching, request deduplication, refresh cooldowns, and automatic GitHub `403`/`429` backoff for:
  - OpenRouter & Hugging Face catalogs (`/api/catalog/live`, 10-min cache, 60 s refresh cooldown)
  - Hugging Face `config.json` inspector (`/api/hf/config`)
  - OpenRouter per-endpoint specs (`/api/openrouter/endpoints`)
  - GitHub Runtime Release Tracker (`/api/runtimes/releases`, 30-min cache, 5-min refresh cooldown)
  - Strictly opt-in **Engine Radar** (`/api/engines/radar`, off by default, queries public GitHub + Codeberg APIs only, 30-min cache, 5-min refresh cooldown)
- **Existing workflows in `.github/workflows/`:**
  - `validate-engines.yml` — job name **`validate`** (runs on every PR to `main` and relevant pushes: schema validation, `npm run lint`, `npm run build:pages`). Safe to mark as a required status check.
  - `pages.yml` — deploys `./dist` to GitHub Pages on push to `main` or manual dispatch.
  - `release-singlefile.yml` — builds `dist-single/inference-and-model-atlas.html` on `v*` tag push (attaches to GitHub Release) or manual dispatch (uploads artifact).
- **Governance & community files already in place:** `LICENSE` (MIT), `README.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md`, `.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/submit-engine.yml`, `.github/ISSUE_TEMPLATE/bug-or-data-fix.yml`, `.github/dependabot.yml`.
- **Important guardrails to preserve:**
  - **No** private Discord scraping anywhere.
  - **No** automatic code execution or auto-editing of `data/engines.json`.
  - All newly submitted/discovered engines start as `UNVERIFIED`.
  - Do **not** add or commit any real API keys or tokens; `GITHUB_TOKEN` is purely optional and server-side only (not needed for GitHub Pages or normal local use).

---

## 2. Step-by-Step Tasks for Local Agent (Hermes)

### Step A — Clone & Verify Locally
1. Clone the user's GitHub repository locally and ensure Node.js 22+ is available.
2. Run:
   ```bash
   npm install
   npm run validate:engines
   npm run lint
   npm run build:pages
   npm run build:singlefile
   ```
3. **Lockfile hygiene:** Right now the repo contains `bun.lock` (from AI Studio) and no `package-lock.json`. The workflows gracefully fall back to `npm install --no-audit --no-fund`, **so they will succeed either way**. Optionally, commit the generated `package-lock.json` via PR/commit so future CI runs use faster deterministic `npm ci` (if you do, also re-enable `cache: 'npm'` in `setup-node@v4` if desired).
4. Optional quick smoke test of the full server:
   - Run `npm run dev`, confirm `http://localhost:3000/api/health` returns `{"ok":true,...}`, verify the UI loads cleanly, then stop the server.
   - Verify `dist-single/inference-and-model-atlas.html` opens cleanly directly from disk (`file://`) with zero broken assets or failing network errors.

### Step B — Enable GitHub Pages (Primary Landing Page)
1. Enable **GitHub Pages** with **Build and deployment → Source: GitHub Actions**:
   ```bash
   gh api -X POST repos/<OWNER>/<REPO>/pages -f build_type=workflow
   # (If Pages already exists, use -X PUT instead.)
   ```
2. Ensure **Actions permissions** allow workflows to run (`Settings → Actions → General`: allow GitHub Actions + read/write workflow permissions only for `release-singlefile.yml` — it already declares `permissions: contents: write` inline).
3. Trigger `pages.yml` if it hasn't run yet:
   ```bash
   gh workflow run pages.yml
   ```
4. Wait until deployment finishes and fetch the exact live URL:
   ```bash
   gh api repos/<OWNER>/<REPO>/pages --jq '.html_url'
   ```

### Step C — Make the GitHub Repo Immediately Obvious & Clickable
1. Set the repository **About** fields (description, homepage = live Pages URL, and clean discovery topics):
   ```bash
   gh repo edit <OWNER>/<REPO> \
     --homepage "<LIVE_PAGES_URL>" \
     --description "Open research atlas comparing LLM architectures, quantization VRAM, KV-cache precision, decode/prefill math, speculative drafters, and 51 community inference engines." \
     --add-topic llm,inference-engine,moe,quantization,gguf,local-llm,speculative-decoding,open-weights
   ```
2. Update the top of **`README.md`** using the real `<LIVE_PAGES_URL>` and `<OWNER>/<REPO>`:
   - Add a big clickable **Open Live Atlas** badge/link directly at the top pointing to `<LIVE_PAGES_URL>`.
   - Wrap the banner image (`./docs/assets/atlas-banner.jpg`) in `<a href="<LIVE_PAGES_URL>">...</a>` so clicking the image actually opens the Atlas!
   - Add a direct **Download Single HTML** link pointing to `https://github.com/<OWNER>/<REPO>/releases/latest`.
   - Remove the placeholder "turn it on once in Settings → Pages" text from the top once live.

### Step D — Publish the First Downloadable Single-File Release (`v1.0.0`)
1. Push tag `v1.0.0` (after Step C's README update if you want that included):
   ```bash
   git tag -a v1.0.0 -m "Inference and Model Atlas v1.0.0"
   git push origin v1.0.0
   ```
2. Verify `.github/workflows/release-singlefile.yml` runs cleanly and attaches **`inference-and-model-atlas.html`** to the `v1.0.0` GitHub Release.
3. Confirm the release download URL works and is not a 404.

### Step E — Lightweight, Non-Nightmare `main` Branch Ruleset
Set up a **minimal** ruleset so the owner is never locked out while still blocking broken PRs from outsiders:
- Target branch: **`main`**
- Rules:
  - Block force-pushes and branch deletion.
  - **Require a pull request before merging** (`required_approving_review_count: 0` so the solo owner can self-merge without waiting for a second reviewer!).
  - **Require status checks to pass before merging:** add check **`validate`** (from `CI & Validate Engine Registry` — runs on every PR to `main`, never hangs on path filters).
  - Allow the **Repository Admin** role to bypass the ruleset if desired for emergency fixes / direct README tweaks.

### Step F — Optional Security & Repo Polish
- Enable **Private vulnerability reporting** (`Settings → Code security and analysis` — matches `SECURITY.md`).
- Enable **Dependabot security updates** (`.github/dependabot.yml` is already set to monthly grouped updates so it won't spam).
- **Skip** setting any `GITHUB_TOKEN` secret on GitHub — GitHub Pages and single-file builds do not use it at all.
- **Skip** auto-merging Dependabot PRs or adding complex CLA/labeler bots (keep maintenance low-friction).

---

## 3. Definition of Done

Hand back to the user with just 4 plain-English confirmations:
1. Live **GitHub Pages URL** (and confirm clicking the README button + banner opens it cleanly).
2. **Release link** with `inference-and-model-atlas.html` attached (and confirm downloading + double-clicking works).
3. Confirmation that `validate` passes and the lightweight `main` ruleset is active without locking the owner out.
4. Note whether `package-lock.json` was committed.
