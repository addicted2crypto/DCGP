# @dcgp/vibe-audit

A local security and quality audit for apps built with AI tools. It runs on your machine, makes no network calls unless you ask, and never sends your code anywhere.

## Run it

```bash
git clone https://github.com/addicted2crypto/DCGP.git
cd DCGP
pnpm install --frozen-lockfile
pnpm -r build
node packages/cli/dist/cli.js audit /path/to/your/app --security
```

| Goal | Command (after `dcgp audit <dir>`) |
|---|---|
| Security findings only | `--security` |
| Also check dependencies for known vulnerabilities, malware and made-up packages | `--online` |
| Audit code you did not write | `--untrusted` |
| Fail a CI job on serious findings | `--fail-on error` |
| Report to share | `--format markdown --output report.md` |
| GitHub code scanning | `--format sarif --output dcgp.sarif` |
| See every rule | `--list-rules` |

`--online` sends dependency names and versions to osv.dev and registry.npmjs.org. That includes the names of private packages in your lockfile. It never sends source code.

## Fix in this order

1. **Leaked secrets.** Revoke and reissue first. Deleting a key from code leaves it in git history.
2. **Open databases.** `supabase-rls` and `firebase-open-rules`.
3. **Critical dependency findings** marked "direct dependency", such as Next.js.
4. **Missing auth, webhooks, injection.**
5. Everything else.

## What it checks

| Rule | Finds |
|---|---|
| `hardcoded-credentials` | Provider keys, database URLs, private keys, Supabase service-role tokens |
| `client-exposed-secret` | Secrets behind `NEXT_PUBLIC_`, `VITE_` and similar; AI SDKs running in the browser |
| `env-file-exposed` | `.env` files tracked by git |
| `supabase-rls` | Tables without row level security, always-true policies, policies trusting `user_metadata` |
| `firebase-open-rules` | Public rules, expired test mode, missing owner checks |
| `missing-auth` | Next.js routes, server actions and cron endpoints with no visible auth check |
| `unverified-webhook` | Webhooks that never check a signature |
| `sql-injection` | SQL built from strings (JS, TS, Python) |
| `untrusted-input-sink` | Request input reaching fetch (SSRF), redirects, files or a shell |
| `unsafe-html-or-eval` | Raw HTML, `eval`, unsafe deserialization |
| `command-injection` | Shell commands built from strings |
| `insecure-config` | TLS checks off, open CORS, unsigned JWTs, debug mode |
| `agent-config-risk` | Agent hooks, auto-run editor tasks, unpinned MCP servers, hidden or manipulative agent instructions |
| `supply-chain-risk` | Install scripts, unpinned dependencies, no lockfile, injectable CI workflows, opaque payloads |
| `vulnerable-dependency`, `suspicious-package` | Known vulnerabilities, known malware, packages that do not exist or are days old (`--online`) |
| `predictable-randomness`, `regex-redos-risk` | Guessable tokens, slow regexes |
| `test-theater`, `type-safety-bypasses`, `stub-markers`, `comment-density-imbalance` | Code quality (skipped by `--security`) |

Rules map to OWASP Top 10:2025, OWASP Top 10 for Agentic Applications, and CWE.

## What it does not check

A clean report does not mean an app is secure. This is a static, pattern-based scan, and it does not:

- Prove that an auth check is correct. It only notices when none is visible, so `missing-auth` needs a human look. It covers Next.js, not Express or other frameworks.
- Follow data across files or through helper functions. Use [Semgrep](https://semgrep.dev) or [CodeQL](https://codeql.github.com).
- Search git history for old secrets. Use [Gitleaks](https://github.com/gitleaks/gitleaks).
- See changes made in the Supabase dashboard. Run Supabase's [Security Advisor](https://supabase.com/docs/guides/database/database-advisors).
- Test a running app or its business logic.

Exit codes: `0` passed, `1` findings at or above `--fail-on`, `2` bad usage or a `--fail-on` run that could not finish. Skipped files and failed lookups are always listed in the report.

## Silence a finding

```ts
// @dcgp-audit-ignore-next-line missing-auth - public contact form, rate limited at the edge
```

Or list rules under `disabled` in `.dcgp/audit.config.json`. Reports state how many findings a repo hides, and `--untrusted` shows them.

## Before opening someone else's repo in an AI agent

Agent hooks, MCP configs and editor tasks can run commands when a repo is opened. Audit first:

```bash
dcgp audit ./their-repo --untrusted --rule agent-config-risk
```

The auditor reads files only. It never runs git, a package manager or any code from the target.
