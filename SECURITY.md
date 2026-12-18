# Security Policy (`001rafsan`)

## Strict Workspace & Repository Isolation

All repositories maintained under **@001rafsan** follow strict separation across three security tiers:

| Tier | Scope | Access & Exposure Policy |
| :--- | :--- | :--- |
| **Tier 1 — Public Product & Showcase Repos** | Flagship web/mobile architectures (`rafsanpay-nfc-bd`, `rboard`, `ismailai`, `appiex`, `mamunwifi`) | Public source only; zero `.env` files, API keys, or client secrets. |
| **Tier 2 — Public AI Agent Skills** | Standalone `SKILL.md` tooling (`agent-skills`, `nfc-card-inspector`) | Isolated from production codebases; enforced via GitHub Actions secret & path-leak CI gates. |
| **Tier 3 — Private & NDA Workspaces** | Client production deployments, commercial integrations, internal ops | Strictly **private repositories**, isolated credentials, never referenced in public profiles or skill registries. |

---

## Core Security Guardrails

1. **Zero-Secret Commits:** No `.env`, API keys, tokens, signing keystores, private certificates, or hardware NFC memory dumps (`*.dump`, `*.mfd`, `*.eml`, `*.nfc`) are permitted in public repositories.
2. **No Local Path Leakage:** Public skills and documentation use portable relative paths only — never hardcoded local user directories.
3. **Authorized Diagnostics Only:** Hardware/NFC tooling (`nfc-card-inspector`) is published strictly for authorized diagnostics, inventory, NDEF debugging, and educational protocol analysis.

---

## Reporting a Security Issue

If you discover a security vulnerability, exposed secret, or unintended data exposure in any public `001rafsan` repository:

1. **Do not** open a public GitHub Issue with exploit details or secret material.
2. Contact via private security advisory or encrypted GitHub security reporting (`Security` tab -> `Report a vulnerability`).
3. Include affected repository name, file path or commit SHA, and reproduction steps.
