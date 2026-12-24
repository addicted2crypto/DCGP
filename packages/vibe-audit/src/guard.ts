/**
 * Guard: DCGP's Verify step applied to code an AI agent is about to write.
 *
 * Judges the file as it would be after the edit, and objects only to problems
 * the edit introduces. Pre-existing problems never block unrelated work.
 */
import type { Finding, Rule } from "./types";
import type { Severity } from "@dcgp/core";
import { fingerprint } from "./baseline";
import { isIgnored, parseIgnoreDirectives } from "./config";
import { isAuditFile } from "./file-kinds";
import { RULE_META } from "./rules/meta";
import { cleanFinding, MAX_FILE_SIZE_BYTES, scanSource, SEVERITY_ORDER } from "./runner";

export interface ProposedEdit {
  /** Path relative to the project, forward slashes. Rules key on it. */
  readonly file: string;
  /** Current content, or "" for a new file. */
  readonly before: string;
  readonly after: string;
}

export interface EditVerdict {
  /** New findings at or above the threshold. Empty means allow. */
  readonly blocking: readonly Finding[];
  /** Message for the agent, explaining what to change. */
  readonly reason: string;
}

export function reviewEdit(
  rules: readonly Rule[],
  edit: ProposedEdit,
  threshold: Severity = "error",
): EditVerdict {
  if (!isAuditFile(edit.file)) return { blocking: [], reason: "" };
  if (edit.after.length > MAX_FILE_SIZE_BYTES) return { blocking: [], reason: "" };
  const security = rules.filter((r) => RULE_META[r.id].category === "security");
  const known = new Map<string, number>();
  for (const f of findingsIn(security, edit.file, edit.before, edit.before)) {
    const id = fingerprint(f);
    known.set(id, (known.get(id) ?? 0) + 1);
  }
  const blocking = findingsIn(security, edit.file, edit.after, edit.before).filter((f) => {
    if (SEVERITY_ORDER[f.severity] < SEVERITY_ORDER[threshold]) return false;
    const id = fingerprint(f);
    const n = known.get(id) ?? 0;
    known.set(id, n - 1);
    return n <= 0;
  });
  return { blocking, reason: blocking.length === 0 ? "" : explain(edit.file, blocking) };
}

/**
 * Only ignore comments already in the file count. Otherwise an agent could
 * wave its own problem through by adding one in the same edit.
 */
function findingsIn(rules: readonly Rule[], file: string, source: string, approvedIn: string): Finding[] {
  if (source === "") return [];
  const out: Finding[] = [];
  const approved = new Set(parseIgnoreDirectives(approvedIn).map((d) => `${d.scope} ${d.ruleId}`));
  const directives = parseIgnoreDirectives(source).filter((d) => approved.has(`${d.scope} ${d.ruleId}`));
  scanSource(rules, file, source, {
    onFinding: (f) => {
      if (!isIgnored(f.ruleId, f.line, directives)) out.push(cleanFinding(f));
    },
    onError: (message) => {
      throw new Error(message);
    },
  });
  return out;
}

function explain(file: string, findings: readonly Finding[]): string {
  const lines = [`DCGP guard blocked this edit to ${file}. It would add ${findings.length} security ${findings.length === 1 ? "problem" : "problems"}:`];
  for (const f of findings.slice(0, 10)) {
    lines.push(`- line ${f.line}, ${f.ruleId}: ${f.message} Fix: ${RULE_META[f.ruleId].fix}`);
  }
  lines.push("Rewrite the edit without the problem. Do not add an ignore comment or work around the guard unless the user approves it.");
  return lines.join("\n");
}
