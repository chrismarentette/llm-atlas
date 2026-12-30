# Contributing to Inference and Model Atlas

Thank you for helping keep the Inference and Model Atlas accurate, open, and useful to the local inference community. Everything in this repository is licensed under the [MIT License](./LICENSE).

## Submitting a New Inference Engine

All engines live in [`data/engines.json`](./data/engines.json). You can contribute in two ways:

1. **Issue Form (easiest):** Go to **Issues → New Issue → Submit Inference Engine** and fill in the repository link, license, backends, formats, and a one-line technical summary.
2. **Pull Request:** Add an entry to the `engines` array in `data/engines.json` and run:
   ```bash
   node scripts/validate-engines.mjs
   ```

### What Happens After an Issue Form Submission

1. The issue is automatically labeled `engine-submission` (and `unverified`).
2. A **maintainer** reviews the submission and applies the **`engine-approved`** label. The automation does not run until both labels are present.
3. The [`Engine Submission PR`](./.github/workflows/engine-submission.yml) workflow parses the issue form with `scripts/issue-form-parser.mjs`, validates required fields, HTTPS public repository URL, category, license, formats, and duplicate `id`/`repoUrl`, sanitizes free text (strips HTML, backticks, control characters), and appends a single entry with `"status": ["UNVERIFIED"]`.
4. If valid, it runs `scripts/validate-engines.mjs` and the parser tests, opens a **draft** pull request (`engine-submission/issue-<n>`) with labels `engine-submission` and `needs-review`, and comments on the issue. If invalid, it comments the exact field errors and opens no PR.
5. **Maintainer approval & merge:** the draft PR requires manual review and merge. There is **no auto-merge**, the workflow never upgrades `VERIFIED`, uses least-privilege `GITHUB_TOKEN` permissions (`contents: write`, `pull-requests: write`, `issues: write` scoped to the job), and never accesses secrets or private data. CODEOWNERS routes `data/engines.json`, `scripts/`, and `.github/` to the repository owner.

### Local Dry-Run (no GitHub writes)

```bash
node scripts/issue-form-parser.mjs \
  --issue-file scripts/fixtures/issue-valid.md \
  --issue-number 123 --data data/engines.json \
  --apply --pr-body /tmp/pr-body.md --summary /tmp/summary.md
npm run test:submission
npm run validate:engines        # schema + duplicate checks; --check-urls=5 for opt-in reachability sample
```

### Entry Schema Example

```json
{
  "id": "my-engine",
  "name": "My Engine",
  "repo": "owner/my-engine",
  "repoUrl": "https://github.com/owner/my-engine",
  "category": "bespoke-hw",
  "status": ["UNVERIFIED"],
  "license": "MIT",
  "summary": "Short factual summary of backends, kernels, and standout capability.",
  "backends": ["cuda", "rocm"],
  "formats": ["GGUF", "FP4"],
  "defaultMultiplier": 1.0,
  "supportsSpeculative": false,
  "supportsOffload": false,
  "modelAffinity": ["Universal"]
}
```

### Valid Values

- **`category`**: `universal`, `llama-fork`, `tiered-moe`, `bespoke-hw`, `consumer-quant`, `rust-native`, `vendor-edge`, `datacenter`, `legacy`
- **`status`**: array containing one or more of `VERIFIED`, `UNVERIFIED`, `CLEAN-ROOM ONLY`, `QUIET`, `MAINTENANCE`, `ARCHIVED`
- **`backends`**: `cuda`, `ada`, `blackwell`, `rocm`, `strix-halo`, `metal`, `vulkan`, `sycl`, `cpu`, `nvme`
- **`defaultMultiplier`**: conservative relative decode efficiency prior vs `llama.cpp` baseline (`1.0`). Please start new submissions near `1.0` unless reproducible comparisons are documented.

### Review & Veracity Guidelines

- **Start as `UNVERIFIED`:** New submissions should use `"status": ["UNVERIFIED"]`. Maintainers upgrade entries to `VERIFIED` after checking repository source, license, and basic buildability.
- **Public sources only:** Only submit publicly accessible repositories (GitHub, Codeberg, GitLab, etc.). Never paste private links or scrape private communities.
- **No opaque installers without notice:** If a project distributes closed binaries, proprietary EULAs, or curl-pipe-bash installers, note it explicitly in `note` and include `CLEAN-ROOM ONLY` when proprietary.
- **Build-from-source preference:** Open-source permissive licenses (`MIT`, `Apache-2.0`, `BSD`) are preferred; restrictive licenses (`BUSL-1.1`, proprietary) should be clearly tagged as reference-only.
- **Keep summaries factual:** Describe architecture, target hardware, quantization formats, and speculative/offload features concisely without marketing hype.

## Reporting Corrections

Spot an inaccurate hardware bandwidth figure, outdated speculative multiplier, archived engine, or stale license? Open an issue or PR with a link to a public benchmark, spec sheet, or release note.
