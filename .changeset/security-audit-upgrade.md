---
"@dcgp/vibe-audit": minor
"@dcgp/cli": minor
"@dcgp/mcp": minor
---

`dcgp audit` becomes a security audit for AI-built apps: 12 new built-in rules (Supabase and Firebase access rules, missing auth, injection, agent config, supply chain), opt-in live dependency checks with `--online`, and `--security`, `--untrusted`, `--output` and `--list-rules`.

Fixed: `--format json` was read as the directory and scanned nothing; a missing directory reported a clean result; reports printed secrets in full; current OpenAI and GitHub key formats were missed; skipped files and crashed rules were silent. Unknown options and formats now exit 2.
