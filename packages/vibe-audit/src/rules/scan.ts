/** Small helpers shared by pattern rules. */
import type { Finding, RuleId } from "../types";
import type { Severity } from "@dcgp/core";

/** Longest span any multi-line pattern may cover. Bounds regex work. */
export const MAX_SPAN = 2000;

export interface Pattern {
  readonly re: RegExp;
  readonly severity: Severity;
  readonly message: string;
}

export function findingAt(
  ruleId: RuleId,
  severity: Severity,
  message: string,
  file: string,
  source: string,
  index: number,
): Finding {
  const lineStart = source.lastIndexOf("\n", index - 1) + 1;
  const nl = source.indexOf("\n", index);
  let line = 1;
  for (let i = source.indexOf("\n"); i !== -1 && i < index; i = source.indexOf("\n", i + 1)) line++;
  return {
    ruleId,
    severity,
    message,
    file,
    line,
    col: index - lineStart + 1,
    snippet: source.slice(lineStart, nl === -1 ? undefined : nl).trim().slice(0, 400),
  };
}

/** True when `index` sits on a line that is only a comment. */
export function onCommentLine(source: string, index: number): boolean {
  const start = source.lastIndexOf("\n", index - 1) + 1;
  return /^\s*(?:\/\/|\*|\/\*|#|--|<!--)/.test(source.slice(start, start + 200));
}

export function scanPatterns(
  ruleId: RuleId,
  file: string,
  source: string,
  patterns: readonly Pattern[],
  /** Off for Markdown: `#` and `*` start headings and bullets, not comments. */
  skipComments = true,
): Finding[] {
  const out: Finding[] = [];
  for (const p of patterns) {
    for (const m of source.matchAll(p.re)) {
      if (skipComments && onCommentLine(source, m.index)) continue;
      out.push(findingAt(ruleId, p.severity, p.message, file, source, m.index));
    }
  }
  return out;
}

/** Blank out SQL comments, preserving offsets. */
export function stripSqlComments(sql: string): string {
  return sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}
