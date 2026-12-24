# @dcgp/mcp

## 1.0.0

### Minor Changes

- [`b80e181`](https://github.com/addicted2crypto/DCGP/commit/b80e181b7f875b333b38d75772aa5e5239ff44b2) Thanks [@addicted2crypto](https://github.com/addicted2crypto)! - New `dcgp guard`: a Claude Code hook that blocks edits which would add a security problem. The audit now reports attack paths, searches git history (`--history`), supports baselines, and writes HTML reports and fix briefs for AI agents.

  New rules: `ai-endpoint-abuse`, `llm-output-sink`, `credential-harvesting`. Agent and skill scanning now sees through encoding, look-alike letters, invisible characters and split commands, and covers bundled scripts.

  Fixed: Markdown headings, bullets and HTML comments in agent files were skipped; TypeScript 7 crashed the audit.

- [`dccbff8`](https://github.com/addicted2crypto/DCGP/commit/dccbff83fa0e1f778f15344e4c891dbfd21b26ba) Thanks [@addicted2crypto](https://github.com/addicted2crypto)! - `dcgp audit` becomes a security audit for AI-built apps: 12 new built-in rules (Supabase and Firebase access rules, missing auth, injection, agent config, supply chain), opt-in live dependency checks with `--online`, and `--security`, `--untrusted`, `--output` and `--list-rules`.

  Fixed: `--format json` was read as the directory and scanned nothing; a missing directory reported a clean result; reports printed secrets in full; current OpenAI and GitHub key formats were missed; skipped files and crashed rules were silent. Unknown options and formats now exit 2.

### Patch Changes

- Updated dependencies [[`b80e181`](https://github.com/addicted2crypto/DCGP/commit/b80e181b7f875b333b38d75772aa5e5239ff44b2), [`dccbff8`](https://github.com/addicted2crypto/DCGP/commit/dccbff83fa0e1f778f15344e4c891dbfd21b26ba)]:
  - @dcgp/vibe-audit@1.0.0
  - @dcgp/core@1.0.0
  - @dcgp/opencode@1.0.0
  - @dcgp/paths@1.0.0
