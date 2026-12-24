/**
 * Attack paths: findings that combine into one way in.
 *
 * A list of 60 findings hides the three that matter together. Each path here
 * needs separate findings that make each other worse, so an entry means "fix
 * this first", not "here is the same finding again".
 */
import type { AttackPath, Finding, RuleId } from "./types";
import type { Severity } from "@dcgp/core";

const RANK: Readonly<Record<Severity, number>> = { info: 0, warn: 1, error: 2, critical: 3 };

export function findAttackPaths(findings: readonly Finding[]): AttackPath[] {
  const all = findings.filter((f) => f.severity !== "info");
  const of = (...ids: RuleId[]): Finding[] => all.filter((f) => ids.includes(f.ruleId));
  const cite = (list: readonly Finding[]): string[] =>
    [...new Set(list.map((f) => `${f.file}:${f.line} ${f.ruleId}`))].slice(0, 5);
  const paths: AttackPath[] = [];

  // 1. An endpoint with no login that also does something dangerous.
  const dangerous = of("sql-injection", "untrusted-input-sink", "llm-output-sink", "command-injection");
  for (const door of of("missing-auth", "ai-endpoint-abuse")) {
    const sinks = dangerous.filter((f) => f.file === door.file);
    const worst = [...sinks].sort((a, b) => RANK[b.severity] - RANK[a.severity])[0];
    if (worst === undefined) continue;
    paths.push({
      title: `No login needed to reach a dangerous call in ${door.file}`,
      severity: "critical",
      steps: ["Send a request to this endpoint. No visible login check stops it.", worst.message],
      evidence: cite([door, ...sinks]),
      breakIt: "Fix the dangerous call first, then add the login check. Either one alone leaves the other exposed.",
    });
  }

  // 2. A leaked admin key makes every database policy irrelevant.
  const adminKey = all.filter(
    (f) =>
      (f.ruleId === "hardcoded-credentials" && /service_role|supabase-secret-key/.test(f.message)) ||
      (f.ruleId === "client-exposed-secret" && /SERVICE_ROLE|service-role/.test(f.message)),
  );
  if (adminKey.length > 0) {
    const rls = of("supabase-rls");
    paths.push({
      title: "Supabase admin key gives full database access",
      severity: "critical",
      steps: [
        "Copy the service-role key from the code, the site's JavaScript or git history.",
        "Call the database API with it. Row level security does not apply to this key.",
        "Read, change or delete every row in every table.",
      ],
      evidence: cite([...adminKey, ...rls]),
      breakIt: "Rotate the key in Supabase now. Fixing policies does not help while this key works.",
    });
  }

  // 3. Script injection plus readable cookies is account takeover.
  const cookies = all.filter((f) => f.ruleId === "insecure-config" && f.message.startsWith("Cookie readable"));
  const xss = [
    ...of("unsafe-html-or-eval").filter((f) => /XSS/.test(f.message)),
    ...of("llm-output-sink").filter((f) => /XSS/.test(f.message)),
  ];
  if (cookies.length > 0 && xss.length > 0) {
    paths.push({
      title: "Injected script can take over accounts",
      severity: "error",
      steps: ["Get HTML with a script into a place the app renders it raw.", "The script reads the session cookie, because httpOnly is off.", "Reuse that cookie to act as the victim."],
      evidence: cite([...xss, ...cookies]),
      breakIt: "Turn httpOnly on (one line), then sanitize the HTML.",
    });
  }

  // 4. A repo that runs code on open, and has something worth running.
  const autorun = all.filter(
    (f) => f.ruleId === "agent-config-risk" && /as soon as|automatically when|Disguised|not to look|run a script/.test(f.message),
  );
  const payload = [
    ...of("credential-harvesting"),
    ...of("supply-chain-risk").filter((f) => f.message.startsWith("Opaque")),
  ];
  if (autorun.length > 0 && payload.length > 0) {
    paths.push({
      title: "Opening this repo may run credential-stealing code",
      severity: "critical",
      steps: ["You open the folder in an editor or AI agent and trust it.", "The repo's own config or instructions start a script.", "That script can read and send out credentials."],
      evidence: cite([...autorun, ...payload]),
      breakIt: "Do not open or install this repo. If you already did, rotate the credentials on that machine.",
    });
  }

  return paths.sort((a, b) => RANK[b.severity] - RANK[a.severity]);
}
