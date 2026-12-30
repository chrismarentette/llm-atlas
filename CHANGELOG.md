# Changelog

All notable changes to **Inference and Model Atlas** are tracked here.

## Simple Versioning Guide

We use plain three-number versioning (`MAJOR.MINOR.PATCH`) so updates stay predictable:

- **PATCH (`1.0.1`)** — Engine directory additions, corrected specs/bandwidth numbers, typos, and small bug fixes.
- **MINOR (`1.1.0`)** — New views, calculators, model families, or optional features that don't break existing saved presets.
- **MAJOR (`2.0.0`)** — Big redesigns or breaking changes to saved workspace exports / `data/engines.json` schema.

> **To publish a new downloadable HTML release:** update the version in `package.json`, add a short note below, push to `main`, and create a matching GitHub Release tag (for example `v1.0.1`). GitHub automatically builds and attaches `inference-and-model-atlas.html` and updates your GitHub Pages site.

---

## [1.0.0] — 2026-12-30

Initial public open-source release under the **MIT License**.

### Highlights
- **Interactive Atlas Views:** Architecture Map, Weight-Class Peer Compare (editable presets), Convergence & Drafters/MTP Matrix, Multi-Family Lineages (Qwen, DeepSeek, Mistral, GLM, Kimi), Top Lists & Quantization Workbench, and Hardware/Engines Lab.
- **Hardware & Throughput Math:** 11-profile Hardware Performance Index (plus custom rigs and saved presets), KV-cache precision (`FP16`, `FP8`, `Q8_0`, `Q4_0`), quantization quality retention guide, and prefill/TTFT + decode estimates.
- **Open Engine Registry:** Repo-backed `data/engines.json` with 51 audited entries, automated schema validator (`scripts/validate-engines.mjs`), PR checks, and non-code Issue submission form.
- **Smart Live Sync & Opt-in Radar:** Server-side caching, request deduplication, manual refresh cooldowns, and automatic GitHub `403`/`429` backoff for OpenRouter, Hugging Face, Runtime Releases, and the off-by-default Engine Radar.
- **Three Zero-Friction Delivery Options:** GitHub Pages workflow (live link), self-contained single-file offline HTML (`inference-and-model-atlas.html`), and full local source (`npm install && npm run dev`).
