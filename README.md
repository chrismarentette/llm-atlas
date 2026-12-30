<p align="center">
  <img src="./docs/assets/atlas-banner.jpg" alt="Inference and Model Atlas — architectural routing and sparse matrix illustration" width="100%" />
</p>

<h1 align="center">Inference &amp; Model Atlas</h1>

<p align="center">
  <strong>An open, editorial research atlas for modern LLM architectures, quantization memory, KV-cache precision, decode/prefill math, speculative drafters, and community inference engines.</strong>
</p>

<p align="center">
  <img alt="Version: 1.0.0" src="https://img.shields.io/badge/Release-v1.0.0-1E3A8A?style=flat-square" />
  <a href="./LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-0F172A?style=flat-square" /></a>
  <img alt="Registry: 51 Engines" src="https://img.shields.io/badge/Engine%20Registry-51%20Entries-047857?style=flat-square" />
  <img alt="Offline HTML: Ready" src="https://img.shields.io/badge/Offline%20Edition-Single%20HTML-B45309?style=flat-square" />
  <img alt="PRs Welcome" src="https://img.shields.io/badge/PRs-Welcome-334155?style=flat-square" />
</p>

<p align="center">
  <a href="#-choose-how-to-use-it">Quick Start</a> ·
  <a href="#-whats-inside">Features</a> ·
  <a href="#-open-engine-registry-dataenginesjson">Engine Registry</a> ·
  <a href="#-rate-limit-protection--optional-github_token">Rate Limits</a> ·
  <a href="./CONTRIBUTING.md">Contribute</a>
</p>

---

## Choose How to Use It

Pick whichever path fits you — from zero-install browsing straight in your browser to full local live syncing.

| Mode | Best for | Setup | Live OpenRouter / HF / GitHub APIs |
| --- | --- | --- | :---: |
| **1. GitHub Pages** *(Live Web)* | Instant landing page — share one link with anyone | Enable **Settings → Pages → GitHub Actions** once, then open your Pages URL | Static baseline |
| **2. Single Offline HTML** | Bring it home — zero Node.js, zero terminal, works on Windows / Mac / Linux | Download `inference-and-model-atlas.html` from **Releases** (or Actions artifacts) and double-click it | Offline-first (no backend needed) |
| **3. Local / Self-Hosted** | Developers & power users wanting live catalogs, `config.json` inspection, and Engine Radar | `npm install && npm run dev` | Full live proxy |

> **Everything core works everywhere:** The Architecture Map, Weight-Class Peer Compare, Convergence & Drafters Matrix, Multi-Family Lineages, Hardware Index, VRAM / KV-cache / throughput / TTFT math, the 51-engine `data/engines.json` directory, custom presets, CSV export, and JSON workspace backup/restore all run **100% locally in your browser** — even inside the single-file offline HTML.

---

## What's Inside

- **Architecture Map** — Interactive plot covering open-weight, open-source, MoE, dense, hybrid linear/SSM, looped-depth, and optional closed API reference models. Add, edit, or replace the entire curated list locally.
- **Weight-Class Peer Compare** — Side-by-side diffs grouped by true weight class (for example, `DeepSeek-V4.1-Flash` vs `Tencent Hy4 / Hy4.1 Flash`, and `Qwen3.8-Flash-Next` vs `Mistral 5 Nano`) with editable presets stored in your browser.
- **Convergence & Drafters Matrix** — Cross-architecture trait matrix paired with a dedicated **Drafters & MTP** comparison (MTP, DFlash/DFlash2, DSpark, DFly2, EAGLE-3, Medusa, external draft models, N-gram lookup), engine readiness, workload lenses (chat, coding, batch 32+), and community spot-check notes.
- **Multi-Family Lineages** — Track architectural evolution across **Qwen**, **DeepSeek**, **Mistral**, **GLM**, and **Kimi**.
- **Top Lists & Quantization Workbench** — 7-quant VRAM, KV-cache precision (`FP16`, `FP8`, `Q8_0`, `Q4_0`), quality retention guide, prefill/TTFT & decode throughput table, and CSV export. *(In local/server mode: live OpenRouter & Hugging Face sync, exact `config.json` inspection, and per-provider OpenRouter endpoint specs.)*
- **Hardware Index & Inference Engines** — Transparent bandwidth/compute math calculator, saved personal hardware rigs (`My Hardware Presets`), editable engine multipliers, and the repo-backed **Inference Engine Directory** (`data/engines.json`).
- **Workspace Export / Import (JSON)** — Back up or move your custom curated list, comparison presets, and saved hardware rigs between browsers or between the hosted link and your offline HTML file.

---

## Open Engine Registry (`data/engines.json`)

The Inference Engine Directory lives directly in [`data/engines.json`](./data/engines.json) as the **single source of truth**. Anyone can submit a new open-source or local inference engine (including niche hardware or personal research projects):

- **Fastest path (no code needed):** Open an issue with the **Submit Inference Engine** template under **Issues**.
- **Direct PR path:** Edit [`data/engines.json`](./data/engines.json) following [`CONTRIBUTING.md`](./CONTRIBUTING.md) and open a Pull Request. Automated CI validates schema integrity, duplicate IDs, and `https://` URLs.

### Explicit Verification & Safety Philosophy

- **No silent auto-promotion:** Every newly submitted or discovered project starts as `UNVERIFIED` until reviewed.
- **No private scraping:** Public sources only (GitHub, Codeberg, Hugging Face, submitted PRs/Issues).
- **No automatic remote code execution:** The Atlas never downloads, installs, or executes engine code on your machine.
- **Opt-in Engine Radar:** Available in local/server mode inside **Engines** and **off by default**. When explicitly clicked, it queries narrow public GitHub & Codeberg searches for recently active projects and gives you a copyable `UNVERIFIED` JSON snippet — it never auto-edits `data/engines.json`.
- **Transparent audit labels:** `VERIFIED`, `UNVERIFIED`, `CLEAN-ROOM ONLY`, `QUIET`, `MAINTENANCE`, and `ARCHIVED` keep benchmark references, proprietary tools, and permissive open-source runtimes clearly separated.

---

## Enable GitHub Pages & Single-File Releases (For Repo Owners)

After pushing this repo to GitHub, two included workflows handle both zero-terminal delivery options automatically:

1. **GitHub Pages (Live Landing Page):**
   - Go to **Settings → Pages → Build and deployment → Source** and pick **GitHub Actions**.
   - Every push to `main` validates `data/engines.json`, runs `npm run build:pages`, and deploys the static Atlas automatically.
   - Add your resulting Pages URL to the repo's **About** website field so visitors can click straight in.
2. **Single-File Offline HTML (Downloadable Release):**
   - Go to **Actions → Build Single-File Offline HTML → Run workflow** (or push a tag like `git tag v1.0.0 && git push --tags`).
   - GitHub automatically attaches a single self-contained **`inference-and-model-atlas.html`** to the Release (or workflow artifact) for zero-install offline use.

---

## Running Locally (Optional Full-Stack Mode with Live APIs)

Requires Node.js 20+ and npm:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. All core features and live public endpoints work anonymously with zero API keys required.

### Build Commands

| Command | Output |
| --- | --- |
| `npm run dev` | Local Express API proxy + Vite frontend on port 3000 |
| `npm run build` | Standard production frontend bundle (`dist/`) |
| `npm run build:pages` | Static relative-path build for GitHub Pages (`dist/`) |
| `npm run build:singlefile` | Self-contained offline HTML (`dist-single/inference-and-model-atlas.html`) |
| `npm run validate:engines` | Validates `data/engines.json` schema, IDs, enums, and `https://` URLs |
| `npm run lint` | TypeScript check (`tsc --noEmit`) |

---

## Rate-Limit Protection & Optional `GITHUB_TOKEN`

You do **not** need a GitHub token for normal personal or local use. The backend proxy protects upstream APIs automatically:

- **Shared server caching & request deduplication:** OpenRouter/Hugging Face catalogs cache for 10 min; Runtime Releases and the opt-in Engine Radar cache for 30 min. Simultaneous visitors share one in-flight request.
- **Manual refresh cooldowns:** Forced refreshes wait 60 s for model catalogs and 5 min for GitHub endpoints so accidental or repeated clicks never spam upstream APIs.
- **Automatic GitHub backoff:** Sequential queries stop immediately on `403`/`429` or when `X-RateLimit-Remaining` hits `0`, honoring `Retry-After` / `X-RateLimit-Reset` before pausing upstream requests until the cooldown resets.

If you host the Node server publicly for many users or hit GitHub rate limits later, copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

- `GITHUB_TOKEN` *(optional, server-side only)* — A **fine-grained personal access token** with **no special permissions** (public read-only access only). Raises GitHub Core limits from 60 to 5,000 req/hr and Search limits from 10 to 30 req/min. Never committed to Git and never exposed to the browser.

---

## Project Ethics, Versioning & Governance

Kept intentionally lightweight so maintaining and contributing stays easy:

- **[Code of Conduct & Data Ethics](./CODE_OF_CONDUCT.md)** — Respectful collaboration, public sources only, honest estimates vs. measured numbers, and `UNVERIFIED` labeling.
- **[Contributing Guide](./CONTRIBUTING.md)** — How to add an engine via Issue Form or PR to `data/engines.json`.
- **[Changelog & Versioning](./CHANGELOG.md)** — Simple `MAJOR.MINOR.PATCH` guide and release notes (currently `v1.0.0`).
- **[Security Policy](./SECURITY.md)** — Safe private reporting and project security boundaries.
- **Automated Hygiene** — PR checklist template, Bug/Data-Fix Issue form, `data/engines.json` schema CI check, and low-noise monthly Dependabot updates.

## Mathematical Honesty Note

Throughput and TTFT numbers are transparent, bandwidth/compute-based estimates designed for comparing models, quantizations, and hardware classes — not guaranteed benchmarks. Use the calibration sliders in **Engines** to match measurements from your own rig.

## License

Released under the [MIT License](./LICENSE). Free for personal, academic, and commercial use with attribution.
