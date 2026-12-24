// @dcgp-audit-ignore-file * - this file defines the patterns the audit rules detect.
/**
 * Rule: hardcoded-credentials
 *
 * Critical-severity. Provider key shapes live in ../redact so detection and
 * redaction can never disagree. Cost of a false positive is low (one ignore
 * comment); cost of a false negative is a leaked key.
 */

import type { Finding, Rule, RuleContext } from "../types";
import { SECRET_PATTERNS } from "../redact";
import { baseName, isEnvFile, isTest } from "../file-kinds";

const PLACEHOLDER =
  /your[_-]|example[_-]|placeholder|todo_|replace[_-]|x{8,}|change[_-]?me|\$\{|\{\{|<[a-z_-]+>|process\.env|os\.environ/i;
const LOCAL_DB = /@(?:localhost|127\.0\.0\.1|0\.0\.0\.0|db|postgres|mysql|redis|mongo|host)(?::|$)/i;

/** Lockfile integrity hashes and generated data are not credentials. */
const SKIP_FILES = /^(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|uv\.lock|poetry\.lock)$/;

export const hardcodedCredentialsRule: Rule = {
  id: "hardcoded-credentials",
  severity: "critical",
  description:
    "Source contains a hardcoded credential (API key, AWS key, JWT, password literal). Move to env vars or a secrets manager.",
  // Real .env files are where secrets belong; env-file-exposed covers them.
  appliesTo: (file) => !isEnvFile(file) && !SKIP_FILES.test(baseName(file)),
  regex(ctx: RuleContext): readonly Finding[] {
    const findings: Finding[] = [];
    const lines = ctx.source.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      if (line.length < 12) continue;
      const reported: (readonly [number, number])[] = [];
      for (const pat of SECRET_PATTERNS) {
        for (const m of line.matchAll(pat.re)) {
          const end = m.index + m[0].length;
          // Specific patterns come first; skip generic ones on the same text.
          if (reported.some(([a, b]) => m.index < b && end > a)) continue;
          if (PLACEHOLDER.test(m[0])) continue;
          if (pat.id === "connection-string" && LOCAL_DB.test(m[0])) continue;

          let severity: Finding["severity"] = "critical";
          let description = pat.description;
          if (pat.id === "jwt") {
            const role = jwtRole(m[0]);
            // The Supabase anon key is public by design; RLS is the control.
            if (role === "anon") continue;
            if (role === "service_role") {
              description = "Supabase service_role key: bypasses all row level security";
            }
          }
          if (pat.id === "google-api-key" && /authDomain|firebaseapp/.test(ctx.source)) {
            severity = "info";
            description =
              "Firebase web API key. Public by design, but restrict it by referrer and API in Google Cloud, and lock down security rules";
          }
          if (pat.id.endsWith("-literal") && isTest(ctx.file)) {
            severity = "info";
            description = `${pat.description} in a test. Fine for a throwaway account, not for a real one`;
          }
          reported.push([m.index, end]);
          findings.push({
            ruleId: "hardcoded-credentials",
            severity,
            message: `${description} (${pat.id}).`,
            file: ctx.file,
            line: i + 1,
            col: m.index + 1,
            snippet: line.slice(Math.max(0, m.index - 40), end + 40).trim(),
          });
        }
      }
    }
    return findings;
  },
};

function jwtRole(token: string): string | null {
  try {
    const payload = Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8");
    const parsed = JSON.parse(payload) as { role?: unknown } | null;
    return typeof parsed?.role === "string" ? parsed.role : null;
  } catch {
    return null;
  }
}
