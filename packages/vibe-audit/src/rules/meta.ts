/**
 * One table of rule metadata: category, standards mapping, and the fix shown
 * next to every finding. Standards: OWASP Top 10:2025, OWASP Top 10 for
 * Agentic Applications (ASI), CWE.
 */
import type { RuleId } from "../types";

export interface RuleMeta {
  readonly category: "security" | "quality";
  /**
   * How often a finding is a real problem. "low" and "medium" rules are
   * heuristics: treat them as "a human should look here".
   */
  readonly confidence: "high" | "medium" | "low";
  readonly standards: readonly string[];
  readonly fix: string;
}

export const RULE_META: Readonly<Record<RuleId, RuleMeta>> = {
  "hardcoded-credentials": {
    category: "security",
    confidence: "high",
    standards: ["CWE-798", "OWASP-A07:2025"],
    fix: "Revoke and reissue the credential first: deleting it from code does not remove it from git history. Then load it from a server-side environment variable.",
  },
  "client-exposed-secret": {
    category: "security",
    confidence: "high",
    standards: ["CWE-200", "OWASP-A01:2025"],
    fix: "Anything with a public prefix ships to every visitor. Rename it without the prefix, use it only in server code, and rotate it if it was ever deployed.",
  },
  "env-file-exposed": {
    category: "security",
    confidence: "high",
    standards: ["CWE-538", "OWASP-A02:2025"],
    fix: "Add .env* to .gitignore (keep !.env.example), run `git rm --cached <file>`, and rotate every value the file held.",
  },
  "supabase-rls": {
    category: "security",
    confidence: "high",
    standards: ["CWE-862", "OWASP-A01:2025"],
    fix: "Enable row level security on every table in an exposed schema and scope policies to the owner, for example using ((select auth.uid()) = user_id).",
  },
  "firebase-open-rules": {
    category: "security",
    confidence: "high",
    standards: ["CWE-862", "OWASP-A01:2025"],
    fix: "Require request.auth.uid to match the document owner, and deny by default.",
  },
  "missing-auth": {
    category: "security",
    confidence: "low",
    standards: ["CWE-306", "OWASP-A01:2025"],
    fix: "Verify the session inside the handler and check that the caller owns the record. Middleware alone is not enough: Next.js has had several middleware bypass CVEs. If public on purpose, add an ignore comment that says why.",
  },
  "unverified-webhook": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-345", "OWASP-A08:2025"],
    fix: "Verify the provider signature over the raw body before acting (Stripe: stripe.webhooks.constructEvent).",
  },
  "sql-injection": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-89", "OWASP-A05:2025"],
    fix: "Use bound parameters ($1, ?) or a tagged sql template. Table and column names cannot be bound: check them against an allowlist.",
  },
  "command-injection": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-78", "OWASP-A05:2025"],
    fix: "Use execFile/spawn with an argument array and no shell. Quoting is not a safe substitute.",
  },
  "untrusted-input-sink": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-20", "CWE-918", "CWE-22", "CWE-601", "OWASP-A01:2025"],
    fix: "Check the value against an allowlist before use: hosts for outbound requests (and block private IP ranges), relative paths for redirects, a fixed base directory for files.",
  },
  "unsafe-html-or-eval": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-79", "CWE-94", "CWE-502", "OWASP-A05:2025"],
    fix: "Render as text, or sanitize HTML with DOMPurify. Replace eval and unsafe deserializers with a parser for the specific format.",
  },
  "insecure-config": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-16", "OWASP-A02:2025"],
    fix: "Turn the protection back on and fix the underlying error it was hiding.",
  },
  "agent-config-risk": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-829", "ASI01", "ASI04", "LLM01:2026"],
    fix: "Read the referenced command or text before opening this repo in an AI agent or trusting the workspace. Remove anything you did not add.",
  },
  "supply-chain-risk": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-1357", "OWASP-A03:2025"],
    fix: "Pin versions, commit a lockfile, install with a release cooldown (pnpm minimumReleaseAge), and pin third-party CI actions to a commit SHA.",
  },
  "ai-endpoint-abuse": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-770", "LLM06:2026", "OWASP-A06:2025"],
    fix: "Require a login or bot check, rate limit per user and per IP, cap output tokens, and set a hard spending limit with your AI provider.",
  },
  "llm-output-sink": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-94", "CWE-79", "LLM10:2026", "ASI05"],
    fix: "Treat model output like user input. Parse it into a strict schema, choose from an allowlist of actions, and never execute or render it directly.",
  },
  "credential-harvesting": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-506", "OWASP-A03:2025"],
    fix: "Do not run this code. If you already did, rotate cloud, git, npm and AI provider credentials on that machine.",
  },
  "vulnerable-dependency": {
    category: "security",
    confidence: "high",
    standards: ["CWE-1395", "OWASP-A03:2025"],
    fix: "Upgrade to the listed version or later, then rerun the audit.",
  },
  "suspicious-package": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-1357", "OWASP-A03:2025"],
    fix: "Confirm the package is real and is the one you meant. AI tools invent package names and attackers register them.",
  },
  "predictable-randomness": {
    category: "security",
    confidence: "medium",
    standards: ["CWE-338", "OWASP-A04:2025"],
    fix: "Use crypto.randomUUID() or crypto.randomBytes().",
  },
  "regex-redos-risk": {
    category: "security",
    confidence: "low",
    standards: ["CWE-1333", "OWASP-A10:2025"],
    fix: "Cap input length before matching, or remove the nested quantifier.",
  },
  "test-theater": {
    category: "quality",
    confidence: "high",
    standards: [],
    fix: "Assert on the behavior of the code under test.",
  },
  "type-safety-bypasses": {
    category: "quality",
    confidence: "high",
    standards: [],
    fix: "Use unknown plus a type guard or schema validation at the boundary.",
  },
  "stub-markers": {
    category: "quality",
    confidence: "high",
    standards: [],
    fix: "Finish it, or track it in an issue and remove the marker.",
  },
  "comment-density-imbalance": {
    category: "quality",
    confidence: "low",
    standards: [],
    fix: "Trim comments that restate the code.",
  },
};
