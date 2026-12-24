/**
 * Markdown formatter. Suitable for PR comments / GitHub Issue bodies.
 */

import type { AuditReport, Severity } from "../types";
import { RULE_META } from "../rules/meta";
import { scopeNotes } from "./notes";

const SEVERITY_BADGE: Readonly<Record<Severity, string>> = {
  info: "INFO",
  warn: "WARN",
  error: "ERROR",
  critical: "CRITICAL",
};

export function formatMarkdown(report: AuditReport): string {
  const lines: string[] = [];
  lines.push("# DCGP vibe-audit report");
  lines.push("");
  const s = report.stats;
  lines.push(
    `Scanned **${s.filesScanned}** files with **${s.rulesRun}** rules in ${s.elapsedMs}ms. ` +
      `TypeScript AST: ${s.tsAstAvailable ? "available" : "regex-only fallback"}.`,
  );
  lines.push("");

  if (report.findings.length === 0) {
    lines.push("No findings.", "", "## Scope", "", ...scopeNotes(report).map((n) => `- ${cell(n)}`));
    return lines.join("\n");
  }

  if ((report.attackPaths ?? []).length > 0) {
    lines.push("## Fix first: attack paths", "");
    for (const p of report.attackPaths ?? []) {
      lines.push(`### ${SEVERITY_BADGE[p.severity]}: ${cell(p.title)}`, "");
      p.steps.forEach((s, i) => lines.push(`${i + 1}. ${cell(s)}`));
      lines.push("", `Break it: ${cell(p.breakIt)}`, "", `Evidence: ${p.evidence.map(cell).join("; ")}`, "");
    }
  }

  lines.push("## Findings");
  lines.push("");
  lines.push("| Severity | Rule | Location | Message |");
  lines.push("|---|---|---|---|");
  for (const f of report.findings) {
    const loc = `\`${f.file.replace(/[`|]/g, "?")}:${f.line}:${f.col}\``;
    lines.push(`| ${SEVERITY_BADGE[f.severity]} | \`${f.ruleId}\` | ${loc} | ${cell(f.message)} |`);
  }
  lines.push("", "## How to fix", "");
  for (const id of new Set(report.findings.map((f) => f.ruleId))) {
    const meta = RULE_META[id];
    const refs = meta.standards.length > 0 ? ` (${meta.standards.join(", ")})` : "";
    lines.push(`- **${id}**${refs}: ${meta.fix}`);
  }
  lines.push("");
  lines.push("## Counts");
  lines.push("");
  lines.push(
    `- critical: ${s.bySeverity.critical ?? 0}` +
      `\n- error: ${s.bySeverity.error ?? 0}` +
      `\n- warn: ${s.bySeverity.warn ?? 0}` +
      `\n- info: ${s.bySeverity.info ?? 0}`,
  );
  lines.push("", "## Scope", "", ...scopeNotes(report).map((n) => `- ${cell(n)}`));
  return lines.join("\n");
}

/** Text from the scanned repo must not break the table or inject markup. */
function cell(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}
