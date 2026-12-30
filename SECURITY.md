# Security Policy

## Scope & Design Principles

Inference and Model Atlas is designed to be safe and minimal by default:

- **Static & offline builds** run entirely in the browser with no backend and no telemetry.
- **No remote code execution:** The Atlas never downloads, installs, or runs third-party inference engines on your machine.
- **Server-only secrets:** Optional environment variables (such as `GITHUB_TOKEN`) live strictly on the backend and are never exposed to client code.
- **Read-only public APIs:** Proxied fetches are restricted to fixed allowlisted public hosts with caching, request deduplication, and automatic rate-limit cooldowns.
- **Registry integrity:** Pull requests editing `data/engines.json` are validated automatically and cannot auto-promote projects past `UNVERIFIED`.

## Supported Versions

Only the latest release on `main` (and the most recent tagged single-file HTML release) receives security fixes.

## Reporting a Vulnerability

Please **do not** open a public Issue for a security vulnerability (such as XSS, URL injection, SSRF, or leaked credentials).

Instead, use **GitHub → Security → Advisories → Report a vulnerability** (once Private Vulnerability Reporting is enabled in repository Settings). Include a short description and steps to reproduce; we aim to acknowledge reports promptly and ship a fix in the next patch release.
