# Evergreen Preset Pairings & Candidate Swap Reports

`DIFF_PRESETS` and each weight class's `featuredPair` in
[`src/data/moeAtlas.ts`](../src/data/moeAtlas.ts) are editorial pairings of
same-role, same-weight-class architectures (for example Heavy Engram Flash
pairs two 220B–552B / 12B–16B-active peer models). They are designed to stay
useful as model names change.

## Metadata (types + data)

Every curated default preset and weight-class featured pair carries:

| Field | Meaning |
| --- | --- |
| `archetype` | Weight-class archetype slug (`compact`, `mid-flash`, `heavy-engram`, `frontier`); must match `WeightClassId`. |
| `reviewedAt` | ISO date (`YYYY-MM-DD`) when a maintainer last checked the pairing against current releases. |
| `reviewCadenceDays` | Expected review interval in days (default **90**). |
| `pairingIntent` | Must be `same-role-weight-class`: both models are peer roles in the same weight class. |

User-saved browser presets may omit these fields; they are treated as custom
and never flagged as stale editorial content. Same-weight-class user presets
saved from Compare view get a `reviewedAt` date, 90-day cadence, and the
same-role intent automatically.

The Compare view shows each preset's reviewed date, marks presets stale once
`now - reviewedAt > reviewCadenceDays` (90 days by default), and shows the
featured-pair review date plus stale warning in Weight-Class Groups.

## Validate curated presets

```bash
npm run check:presets                 # validates IDs, metadata, featured pairs, pairing intent
npm run check:presets -- --strict-stale  # also fail if any review is past cadence
npm run check:presets -- --json       # machine-readable output
npm run test:presets                  # fixture tests for rules + candidate report
```

`scripts/check-presets.mjs` asserts:

- every `DIFF_PRESETS` id is unique and every preset pair id exists in `MODELS`;
- every preset and `WEIGHT_CLASSES[].featuredPair` model shares the preset's
  `archetype` / weight class (same-role weight-class pairing) and pairs two
  distinct models;
- `archetype`, `reviewedAt`, `reviewCadenceDays`, and `pairingIntent` are
  present and well formed;
- stale reviews (> cadence days) emit warnings unless `--strict-stale` is set.

Validation rules live in `scripts/lib/preset-validate.mjs` with fixtures in
`scripts/fixtures/presets/`.

## Weekly candidate-swap report (advisory only)

```bash
npm run fetch:live            # optional: refresh public/live-catalog.json
npm run report:candidates     # prints proposed candidates per archetype
npm run report:candidates -- --catalog scripts/fixtures/live-catalog.sample.json --top 3
npm run report:candidates -- --json
```

`scripts/candidate-swaps.mjs` reads the curated `MODELS` / `WEIGHT_CLASSES` /
`DIFF_PRESETS` plus `public/live-catalog.json` when present (or `--catalog`).
For each archetype it prints:

- the current featured pair and preset review dates;
- proposed top OpenRouter candidates ranked by blended price then recency;
- proposed top Hugging Face candidates ranked by downloads then likes;
- mainline curated alternates not already in the featured pair.

Candidates already represented in `MODELS` (via `matchKeywords` / name) are
filtered out, and live models are mapped to archetypes by inferred parameter
count. The report **never writes files or applies swaps** — a maintainer
reviews proposals, edits `src/data/moeAtlas.ts`, bumps `reviewedAt`, and runs
`npm run check:presets`. If the snapshot is missing the report still prints
curated/mainline information; snapshots older than 14 days are labeled stale.

## Review cadence

1. Keep `reviewedAt` current when reviewing or changing a preset/pairing.
2. Every ~90 days (or when a stale badge appears in the UI), run
   `npm run report:candidates`, evaluate proposed swaps against primary model
   sources (Hugging Face configs/release notes), and update pairings if a
   better same-role peer exists.
3. Validate with `npm run check:presets` and `npm run test:presets`.
