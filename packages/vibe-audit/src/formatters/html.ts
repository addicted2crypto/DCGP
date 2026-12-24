/** Single-file HTML report: no scripts, no network, safe to email or print. */
import type { AuditReport, Finding, Severity } from "../types";
import { RULE_META } from "../rules/meta";
import { scopeNotes } from "./notes";

const LABEL: Readonly<Record<Severity, string>> = {
  critical: "Critical",
  error: "High",
  warn: "Medium",
  info: "Low",
};
const ORDER: readonly Severity[] = ["critical", "error", "warn", "info"];

const esc = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function formatHtml(report: AuditReport): string {
  const s = report.stats;
  const counts = ORDER.map((sev) => `${s.bySeverity[sev] ?? 0} ${LABEL[sev].toLowerCase()}`).join(", ");
  const paths = report.attackPaths ?? [];
  const byRule = new Map<string, Finding[]>();
  for (const f of report.findings) byRule.set(f.ruleId, [...(byRule.get(f.ruleId) ?? []), f]);

  const pathHtml = paths
    .map(
      (p) => `<article class="${p.severity}"><h3>${esc(p.title)}</h3><ol>${p.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
<p><strong>Break it:</strong> ${esc(p.breakIt)}</p><p class="ref">${p.evidence.map((e) => `<code>${esc(e)}</code>`).join(" ")}</p></article>`,
    )
    .join("\n");

  // Findings arrive sorted by severity, so groups appear worst first.
  const groups = [...byRule.values()]
    .map((list) => {
      const first = list[0];
      if (first === undefined) return "";
      const meta = RULE_META[first.ruleId];
      const rows = list
        .map(
          (f) => `<li><span class="sev">${LABEL[f.severity]}</span> <code>${esc(f.file)}:${f.line}</code><br>${esc(f.message)}${f.snippet === "" ? "" : `<pre>${esc(f.snippet)}</pre>`}</li>`,
        )
        .join("\n");
      const refs = [...meta.standards, `${meta.confidence} confidence`].join(", ");
      return `<details class="${first.severity}"${first.severity === "critical" || first.severity === "error" ? " open" : ""}><summary>${esc(first.ruleId)} <span>${list.length}</span></summary>
<p><strong>Fix:</strong> ${esc(meta.fix)}</p><p class="ref">${esc(refs)}</p><ul>${rows}</ul></details>`;
    })
    .join("\n");

  const headline =
    s.complete === false
      ? "This audit is incomplete"
      : report.findings.length === 0
        ? "No findings"
        : `${report.findings.length} findings: ${counts}`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>DCGP security audit</title><style>
:root{color-scheme:light dark;--line:#8885;--soft:#8881}
body{font:16px/1.55 system-ui,sans-serif;max-width:56rem;margin:0 auto;padding:2rem 1rem}
h1{margin:0;font-size:1.6rem}h2{margin:2.5rem 0 .75rem;font-size:1.2rem}h3{margin:0;font-size:1rem}
article,details{border:1px solid var(--line);border-left:5px solid #888;border-radius:6px;padding:.8rem 1rem;margin:.75rem 0}
.critical{border-left-color:#c62828}.error{border-left-color:#d9730d}.warn{border-left-color:#b8960c}
summary{cursor:pointer;font-weight:600}summary span{opacity:.7;font-weight:400}
ul{list-style:none;padding:0}li{margin:.6rem 0}ol{padding-left:1.4rem}
pre,code{font:13px/1.45 ui-monospace,Consolas,monospace;overflow-wrap:anywhere}
pre{background:var(--soft);padding:.5rem;border-radius:4px;white-space:pre-wrap;margin:.3rem 0}
.sev{font-weight:600}.ref{font-size:.85rem;opacity:.8}
</style></head><body>
<h1>DCGP security audit</h1><p>${esc(headline)}</p>
${paths.length > 0 ? `<h2>Fix first: how someone could get in</h2>\n${pathHtml}` : ""}
${groups === "" ? "" : `<h2>Findings</h2>\n${groups}`}
<h2>What this covers</h2><p>${s.filesScanned} files, ${s.rulesRun} rules.</p><ul>${scopeNotes(report).map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
</body></html>`;
}
