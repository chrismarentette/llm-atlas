# Changelog

All notable changes to **Inference and Model Atlas** are tracked here.

## Simple Versioning Guide

We use plain three-number versioning (`MAJOR.MINOR.PATCH`) so updates stay predictable:

- **PATCH (`1.0.1`)** — Engine directory additions, corrected specs/bandwidth numbers, typos, and small bug fixes.
- **MINOR (`1.1.0`)** — New views, calculators, model families, or optional features that don't break existing saved presets.
- **MAJOR (`2.0.0`)** — Big redesigns or breaking changes to saved workspace exports / `data/engines.json` schema.

> **To publish a new downloadable HTML release:** update the version in `package.json`, add a short note below, push to `main`, and create a matching GitHub Release tag (for example `v1.0.1`). GitHub automatically builds and attaches `inference-and-model-atlas.html` and updates your GitHub Pages site.

---

## [1.4.0] — 2026-12-30

Hardware preset builder, compatibility checks & collapsible UI polish.

### Highlights
- Added hardware spec table (33 AI Studio profiles + RTX 4060 8 GB node1 profile = 34 profiles), exact DDR bandwidth formula, 1x–8x multi-GPU scaling, and six starter hardware presets with inline edit/restore.
- Added lightweight engine↔hardware backend-overlap compatibility checker (compatible / cpu-only / incompatible / unknown; `strix-halo` -> `rocm`/`vulkan`, `ada`/`blackwell` -> `cuda`) with recommended-engine filtering, calculator compatibility grouping, warning on incompatible engine switch, and "Compatible w/ <hw>" filter.
- Added HardwarePresetForm + searchable HardwareSpecLookupTable; custom presets save only compatible recommended engines.
- Added collapsible detail/UX polish across ProgressiveDisclosure, Engines & Hardware, Live Top Lists, Compare, Sparsity Map, and compact sticky app header with quiet fresh-data info popover (live feed vs specs-reviewed, UTC stamps).
- Corrected node1 hardware reference: RTX 4060 (8 GB, 272 GB/s GDDR6 128-bit) + DDR5-5600 dual-channel (89.6 GB/s theoretical); node2 Strix Halo 128 GB LPDDR5X-8000 256-bit 256 GB/s UMA confirmed.

## [1.3.0] — 2026-12-30

UX, navigation, flow diagrams & monochrome iconography.

### Highlights
- Added fuzzy/exclusion search with dotless version matching (e.g. `deepseek 41` -> DeepSeek-V4.1), `#hash` deep-linking, and a Quick Jump palette (`Cmd-K` / `/`).
- Added sortable column headers across Master View, Top Lists, Weight-Class Groups, and Engines, with consistent sort-indicator labels in Master View.
- Replaced the inline Architecture Map help box with a portaled "New here?" header dialog below the sticky header; fixed light/dark modal and drawer backdrops; top-aligned the Architecture Map scatter plot.
- Moved Compare's review date, Restore defaults, and Save current pair actions into the top toolbar row; added a dismissible plain-English Welcome & Section Guide with clickable links.
- Added plain-English glossary hints for Key Divergences & Peer Parity, Weight Class, Origin & Derivative Check, Provenance, Blended $/1M Price, and Engine Index Multiplier.
- Added conceptual Token Flow diagrams in Architecture Map and side-by-side in Compare highlighting stage differences (input/offload, attention/KV, dense vs. expert routing, looped depth, drafting).
- Added restrained monochrome lucide-react icons for navigation tabs, access badges, origin/derivation badges, and flow stages.

## [1.2.0] — 2026-12-30

Model origin and derivation tracking.

### Highlights
- Added model origin/derivation taxonomy (`original`, `joint-collab`, same-maker-derived, cross-maker-derivative, quant-repack, unknown) with audited curated entries, lineage notes, and inferred/multi-model-bundle markers.
- Extracts upstream ancestry from Hugging Face `base_model` tags/card data and OpenRouter model hints, plus a verified rebranded-derivative registry (Ornith, Edge0, Qwen3.8-27B derivatives); propagated through quant math, plain-language hints, badges, Base lines, origin filter/search, and catalog/lineage/compare views.

## [1.1.3] — 2026-12-30

Engine registry addition.

### Changes
- Added `junkgpulab/404-engine` to `data/engines.json` as `UNVERIFIED` (MIT): Q4E-derived CUDA engine for Qwen4-35B-A3B on two Tesla P100 16 GB cards; Pascal/CUDA-only, not portable to node2 AMD/HIP.

## [1.1.2] — 2026-12-30

Master View layout cleanup.

### Fixes
- Removed duplicate Local/Open/Closed access summary cards and repeated legend badges from the Master View header (access facet tabs are the single filter/count control).
- Removed duplicated section title next to the access badge and repeated "Local-Open" chapter kicker wording; tightened header copy.

## [1.1.1] — 2026-12-30

Dark-mode contrast patch.

### Fixes
- Reworked provenance/access/plain-language pills and stale-preset warning badges onto tokenized status/info/neutral CSS variables so they no longer stay on light-mode backgrounds in dark theme.
- Added tokenized dark variants for closed-cloud family accents (Claude/GPT/Gemini/Grok) and fixed primary-action button contrast (`text-ink-contrast`/hover token).

## [1.1.0] — 2026-12-30

Significant UX and automation addition (minor bump).

### Highlights
- **Weekly live snapshot + veracity provenance:** GitHub Pages now bakes a weekly OpenRouter/Hugging Face snapshot (Sundays 06:17 UTC), with visible snapshot-fetched and Last-veracity-checked timestamps; static/offline editions load the snapshot read-only with curated fallback.
- **Rotating veracity spot-check:** deterministic L1-3 entry rotation over engines/models with bounded optional network checks, cursor/history in `data/veracity.json`, and local process docs (`docs/VERACITY.md`).
- **Unified Local/Open/Closed Master View:** access metadata (`local-open`, `api-open`, `closed-api`), conservative closed/cloud reference entries with provenance markers, facet filters and drill-down sections.
- **Evergreen preset design:** preset archetype/role metadata, review freshness checks, stale warnings, and advisory weekly candidate-swap report.
- **Progressive disclosure & light hints:** plain-language glossary hints, More Detail/collapse, expert toggle, why-compared captions, and a 4-step start-here path.
- **Quiet dark theme:** Light/Dark/System toggle persisted locally, tokenized dark palette, readable status/chart colors.
- **Engine submission automation:** approved engine-submission issue forms become validated draft PRs (maintainer label gate, least-privilege token, UNVERIFIED only, no auto-merge) plus PR hygiene checks/CODEOWNERS.

## [1.0.0] — 2026-12-30

Initial public open-source release under the **MIT License**.

### Highlights
- **Interactive Atlas Views:** Architecture Map, Weight-Class Peer Compare (editable presets), Convergence & Drafters/MTP Matrix, Multi-Family Lineages (Qwen, DeepSeek, Mistral, GLM, Kimi), Top Lists & Quantization Workbench, and Hardware/Engines Lab.
- **Hardware & Throughput Math:** 11-profile Hardware Performance Index (plus custom rigs and saved presets), KV-cache precision (`FP16`, `FP8`, `Q8_0`, `Q4_0`), quantization quality retention guide, and prefill/TTFT + decode estimates.
- **Open Engine Registry:** Repo-backed `data/engines.json` with 51 audited entries, automated schema validator (`scripts/validate-engines.mjs`), PR checks, and non-code Issue submission form.
- **Smart Live Sync & Opt-in Radar:** Server-side caching, request deduplication, manual refresh cooldowns, and automatic GitHub `403`/`429` backoff for OpenRouter, Hugging Face, Runtime Releases, and the off-by-default Engine Radar.
- **Three Zero-Friction Delivery Options:** GitHub Pages workflow (live link), self-contained single-file offline HTML (`inference-and-model-atlas.html`), and full local source (`npm install && npm run dev`).
