---
"@dcgp/vibe-audit": minor
"@dcgp/cli": minor
"@dcgp/mcp": minor
---

New `dcgp guard`: a Claude Code hook that blocks edits which would add a security problem. The audit now reports attack paths, searches git history (`--history`), supports baselines, and writes HTML reports and fix briefs for AI agents.

New rules: `ai-endpoint-abuse`, `llm-output-sink`, `credential-harvesting`. Agent and skill scanning now sees through encoding, look-alike letters, invisible characters and split commands, and covers bundled scripts.

Fixed: Markdown headings, bullets and HTML comments in agent files were skipped; TypeScript 7 crashed the audit.
