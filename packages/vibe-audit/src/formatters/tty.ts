/**
 * TTY formatter. Plain ASCII, no color codes (HARDRULES no-emoji + slim).
 * Format: `<file>:<line>:<col> [<severity>] <ruleId>: <message>`
 */

import type { AuditReport, Severity } from "../types";
import { RULE_META } from "../rules/meta";
import { scopeNotes } from "./notes";

const SEVERITY_LABEL: Readonly<Record<Severity, string>> = {
  info: "info ",
  warn: "warn ",
  error: "error",
  critical: "CRIT ",
};

export function formatTty(report: AuditReport): string {
  const lines: string[] = [];
  const explained = new Set<string>(); // print each fix once, not per finding
  for (const p of report.attackPaths ?? []) {
    lines.push(`ATTACK PATH [${SEVERITY_LABEL[p.severity]}]  ${p.title}`);
    p.steps.forEach((s, i) => lines.push(`    ${i + 1}. ${s}`));
    lines.push(`    see: ${p.evidence.join(", ")}`, `    break it: ${p.breakIt}`, "");
  }
  for (const f of report.findings) {
    lines.push(
      `${f.file}:${f.line}:${f.col}  [${SEVERITY_LABEL[f.severity]}]  ${f.ruleId}: ${f.message}`,
    );
    if (f.snippet.length > 0) lines.push(`    | ${f.snippet}`);
    if (!explained.has(f.ruleId)) lines.push(`    fix: ${RULE_META[f.ruleId].fix}`);
    explained.add(f.ruleId);
  }
  lines.push("");
  lines.push(formatStats(report));
  for (const note of scopeNotes(report)) lines.push(note);
  return lines.join("\n");
}

function formatStats(report: AuditReport): string {
  const s = report.stats;
  const sev = s.bySeverity;
  return [
    `Scanned ${s.filesScanned} files with ${s.rulesRun} rules in ${s.elapsedMs}ms`,
    `Findings: critical=${sev.critical ?? 0}  error=${sev.error ?? 0}  warn=${sev.warn ?? 0}  info=${sev.info ?? 0}`,
    `TypeScript AST: ${s.tsAstAvailable ? "available" : "not installed (regex-only mode)"}`,
  ].join("\n");
}
