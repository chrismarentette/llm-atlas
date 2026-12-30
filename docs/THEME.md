# Light / Dark / System Theme

The Atlas ships a restrained, editorial dark theme alongside the default warm-paper light theme. No telemetry or network calls are involved — the preference is stored only in your browser's `localStorage` (`moe-atlas-theme-v1`).

## Using the toggle

The header has a three-state segmented control:

- **Light** — always the warm alabaster paper theme.
- **Dark** — quiet warm-charcoal canvas (`#141311`) with off-white ink and lift-only accents (no neon).
- **System** (default) — follows `prefers-color-scheme` and updates live when the OS switches appearance.

The choice is applied to `document.documentElement` via `data-theme="light" | "dark"`, `style.colorScheme`, and the `meta[name="theme-color"]` value. A tiny inline script in `index.html` applies the saved/system theme before first paint to avoid a flash of the wrong theme.

## Design tokens

All semantic colors live in `src/index.css`:

- Tailwind `@theme` tokens: `--color-canvas`, `--color-surface`, `--color-surface-muted`, `--color-border-hairline`, `--color-border-strong`, `--color-ink`, `--color-ink-secondary`, `--color-ink-muted`, `--color-lapis`, `--color-lapis-soft`, plus hover/focus/contrast and status tokens (`warn`, `good`, `bad`).
- `html[data-theme='dark']` overrides those variables (and the `--atlas-family-*` / `--atlas-band-*` chart palettes) with dark-surface-safe values. A `prefers-color-scheme: dark` fallback covers the no-JS case.
- Components should use the semantic tokens (e.g. `bg-surface`, `text-ink-muted`, `bg-warn-bg`, `text-warn-ink`, `bg-bad-bg`, `text-bad-ink`, `bg-good-bg`, `text-good-ink`) rather than hardcoded Tailwind palette utilities, so both themes stay legible.

SVG charts (Architecture Map) and data-driven family/accent colors reference CSS variables so they adapt automatically when the theme changes.
