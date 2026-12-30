# Inference and Model Atlas

An open, editorial research atlas for comparing modern LLM architectures, quantization memory footprints, KV-cache precision, decode and prefill throughput math, speculative decoding drafters, and community inference engines.

Built for local hardware enthusiasts, systems engineers, and researchers — completely open under the [MIT License](./LICENSE).

## What It Covers

- **Architecture Map** — Interactive plot comparing open-weight, open-source, MoE, dense, hybrid linear/SSM, looped-depth, and optional closed API reference models. Edit or replace the entire curated list locally.
- **Weight-Class Peer Compare** — Side-by-side diffs grouped by true weight class (for example, `DeepSeek-V4.1-Flash` vs `Tencent Hy4 / Hy4.1 Flash`, and `Qwen3.8-Flash-Next` vs `Mistral 5 Nano`) with editable presets.
- **Convergence & Drafters Matrix** — Cross-architecture trait matrix paired with a dedicated **Drafters & MTP** comparison (MTP, DFlash/DFlash2, DSpark, DFly2, EAGLE-3, Medusa, external draft models, N-gram lookup), engine readiness, workload lenses (chat, coding, batch 32+), and community spot-check notes.
- **Multi-Family Lineages** — Track architectural evolution across **Qwen**, **DeepSeek**, **Mistral**, **GLM**, and **Kimi**.
- **Live OpenRouter & Hugging Face Top Lists** — Real-time public catalog sync with:
  - Exact Hugging Face `config.json` inspection (layers, KV heads, routed experts, max positions, native quant method)
  - OpenRouter per-endpoint provider specs (quantization, pricing, uptime)
  - One-click promotion into your personal curated atlas
  - Full 7-quant VRAM, KV-cache precision, quality retention, and throughput table + CSV export
- **Hardware Index & Inference Engines** — Transparent mathematical decode and prefill/TTFT estimator, KV-cache quantization (`FP16`, `FP8`, `Q8_0`, `Q4_0`), quantization quality retention guide, live GitHub release tags, saved personal hardware rigs (`My Hardware Presets`), and the repo-backed **Inference Engine Directory** (`data/engines.json`).
- **Workspace Export / Import (JSON)** — Back up or move your custom curated list, comparison presets, and saved hardware rigs across browsers.

## Open Community Engine Registry (`data/engines.json`)

The Inference Engine Directory is stored directly in this repository at [`data/engines.json`](./data/engines.json) as the single source of truth.

Anyone can propose a new open-source or local inference engine (including niche hardware or personal research projects):

- **Fastest path (no code needed):** Open an issue using the **Submit Inference Engine** template under Issues.
- **Direct PR path:** Edit [`data/engines.json`](./data/engines.json) following [`CONTRIBUTING.md`](./CONTRIBUTING.md) and open a Pull Request. Automated validation checks schema integrity, duplicate IDs, and `https://` URLs.

### Explicit Verification & Safety Philosophy

- **No silent auto-promotion:** Every newly submitted or discovered project starts as `UNVERIFIED` until reviewed.
- **No automatic remote code execution:** The atlas never downloads, installs, or executes engine code on your machine.
- **Opt-in Engine Radar:** Inside **Engines**, an optional **Engine Radar** button is **off by default**. When explicitly clicked, it queries public GitHub and Codeberg search APIs for niche, recently active engine repos (plus optional Hugging Face format signals) and surfaces candidates for manual review — it never auto-modifies `data/engines.json`.
- **Transparent audit labels:** `VERIFIED`, `UNVERIFIED`, `CLEAN-ROOM ONLY`, `QUIET`, `MAINTENANCE`, and `ARCHIVED` keep benchmark references, proprietary tools, and permissive open-source runtimes clearly separated.

## Running Locally

### Requirements
- Node.js 20+ (or compatible LTS)
- npm

### Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. All core features work anonymously with zero API keys required.

### Optional Environment Variables & Rate-Limit Protection

You do **not** need a GitHub token for normal personal or local use. The backend proxy protects upstream APIs automatically:

- **Shared server caching & request deduplication:** OpenRouter/Hugging Face catalogs cache for 10 min; Runtime Releases and the opt-in Engine Radar cache for 30 min. Simultaneous visitors share a single in-flight request.
- **Manual refresh cooldowns:** Forced refreshes are throttled server-side (60 s for model catalogs, 5 min for GitHub endpoints) so accidental or repeated clicks never spam upstream APIs.
- **Automatic GitHub backoff:** Sequential queries halt immediately on `403`/`429` or when `X-RateLimit-Remaining` hits `0`, honoring `Retry-After` / `X-RateLimit-Reset` before pausing upstream requests until the cooldown resets.

If you host this app publicly for many users or hit GitHub rate limits later, copy `.env.example` to `.env` and add an optional read-only token:

```bash
cp .env.example .env
```

- `GITHUB_TOKEN` *(optional, server-side only)* — A **fine-grained personal access token** with **no special permissions** (public read-only access only). Raises GitHub Core limits from 60 to 5,000 req/hr and Search limits from 10 to 30 req/min. Never committed to Git and never exposed to the browser.

### Scripts

- `npm run dev` — Start Express API proxy + Vite frontend on port 3000
- `npm run build` — Build production frontend bundle to `dist/`
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `node scripts/validate-engines.mjs` — Validate `data/engines.json` schema, IDs, categories, statuses, and URLs

## Mathematical Honesty Note

Throughput and TTFT numbers are transparent, bandwidth/compute-based estimates designed for comparing models, quantizations, and hardware classes — not guaranteed benchmarks. Use the calibration sliders in **Engines** to match measurements from your own rig.

## License

Released under the [MIT License](./LICENSE). Free for personal, academic, and commercial use with attribution.
