/** Honest-scope lines printed with every human-readable report. */
import type { AuditReport } from "../types";

const MAX_WARNINGS = 20;

export function scopeNotes(report: AuditReport): string[] {
  const s = report.stats;
  const out: string[] = [];
  if (s.complete === false) out.push("INCOMPLETE: part of this audit did not run. See warnings.");
  const warnings = s.warnings ?? [];
  for (const w of warnings.slice(0, MAX_WARNINGS)) out.push(`Warning: ${w}`);
  if (warnings.length > MAX_WARNINGS) out.push(`Warning: ${warnings.length - MAX_WARNINGS} more (see --format json).`);
  if ((s.suppressed ?? 0) > 0) {
    out.push(`Hidden by this repo's own ignore settings: ${s.suppressed}. Use --untrusted to see them.`);
  }
  if ((s.baselined ?? 0) > 0) out.push(`Already accepted in the baseline, not shown: ${s.baselined}.`);
  if ((s.disabledRules ?? []).length > 0) {
    out.push(`Rules turned off by this repo's config: ${(s.disabledRules ?? []).join(", ")}. Use --untrusted to run them.`);
  }
  out.push("Static checks only. Not tested: whether auth checks are correct, business logic, live deployment, and git history unless --history was used.");
  return out;
}
