/**
 * SARIF v2.1.0 formatter. Output uploadable to GitHub Code Scanning.
 *
 * Spec: https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html
 * Minimal implementation: tool, rules, results. No fixes / artifacts arrays.
 */

import type { AuditReport, Severity } from "../types";
import { createHash } from "node:crypto";
import { BUILTIN_RULES } from "../rules";
import { RULE_META } from "../rules/meta";
import type { RuleId } from "../types";

const SEVERITY_TO_LEVEL: Readonly<Record<Severity, "note" | "warning" | "error">> = {
  info: "note",
  warn: "warning",
  error: "error",
  critical: "error",
};

/** GitHub ranks code-scanning alerts by this 0-10 score. */
const SECURITY_SEVERITY: Readonly<Record<Severity, string>> = {
  info: "2.0",
  warn: "5.0",
  error: "8.0",
  critical: "9.5",
};

/** Rules that only exist in online mode have no entry in BUILTIN_RULES. */
const ONLINE_RULES: readonly { id: RuleId; severity: Severity; description: string }[] = [
  { id: "vulnerable-dependency", severity: "error", description: "Dependency with known vulnerabilities (osv.dev)." },
  { id: "suspicious-package", severity: "error", description: "Dependency that is malicious, missing from the registry, or brand new." },
];

export function formatSarif(report: AuditReport): string {
  const sarif = {
    version: "2.1.0",
    $schema:
      "https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json",
    runs: [
      {
        tool: {
          driver: {
            name: "dcgp-vibe-audit",
            version: "1.0.0-rc.0",
            informationUri: "https://github.com/addicted2crypto/DCGP",
            rules: [...BUILTIN_RULES, ...ONLINE_RULES].map((r) => ({
              id: r.id,
              name: r.id,
              shortDescription: { text: r.description.split(".")[0] ?? r.description },
              fullDescription: { text: r.description },
              defaultConfiguration: { level: SEVERITY_TO_LEVEL[r.severity] },
              help: { text: RULE_META[r.id].fix },
              properties: {
                tags: [RULE_META[r.id].category, ...RULE_META[r.id].standards],
                precision: RULE_META[r.id].confidence,
                ...(RULE_META[r.id].category === "security"
                  ? { "security-severity": SECURITY_SEVERITY[r.severity] }
                  : {}),
              },
            })),
          },
        },
        invocations: [
          {
            executionSuccessful: report.stats.complete !== false,
            toolExecutionNotifications: (report.stats.warnings ?? []).map((w) => ({
              level: "warning",
              message: { text: w },
            })),
          },
        ],
        results: report.findings.map((f) => ({
          ruleId: f.ruleId,
          level: SEVERITY_TO_LEVEL[f.severity],
          message: { text: f.message },
          // Line numbers move; rule + file + matched text identifies an alert.
          partialFingerprints: {
            "dcgpFinding/v1": createHash("sha256")
              .update(`${f.ruleId}|${f.file}|${f.snippet}`)
              .digest("hex")
              .slice(0, 32),
          },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: encodeURI(f.file) },
                region: {
                  startLine: f.line,
                  startColumn: f.col,
                  snippet: { text: f.snippet },
                },
              },
            },
          ],
        })),
      },
    ],
  };
  return JSON.stringify(sarif, null, 2);
}
