/**
 * Audit runner. Walks files, applies rules, collects findings, applies
 * ignore directives + per-glob disabling. Pure orchestration; rules
 * themselves do all detection.
 *
 * Guiding principle: "no findings" must never mean "did not look". Anything
 * skipped, crashed or suppressed is reported in `stats`.
 */

import { existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import type {
  AuditConfig,
  AuditOptions,
  AuditReport,
  Finding,
  IgnoreDirective,
  Rule,
  RuleId,
  Severity,
  TsAstHandle,
} from "./types";
import { walkSourceFiles } from "./file-walker";
import { loadAuditConfig, parseIgnoreDirectives, isIgnored } from "./config";
import { tryLoadTypeScript, parseSourceFile } from "./ast/ts-loader";
import { isJsTs } from "./file-kinds";
import { readTrackedFiles } from "./git-index";
import { matchesGlobLite } from "./glob";
import { isLockOrManifest, runOnlineChecks } from "./online";
import { RULE_META } from "./rules/meta";
import { safeText } from "./redact";
import { findAttackPaths } from "./attack-paths";
import { withoutBaseline } from "./baseline";
import { scanHistory, secretId } from "./history";
import { detectSecrets } from "./rules/hardcoded-credentials";

/**
 * Maximum file size we will read in bytes. Files larger than this are
 * skipped to avoid OOM on a malicious or generated multi-GB file. Same
 * principle as @dcgp/core's SessionState size cap.
 */
export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

/** Beyond this, a line is machine-generated and only secret/payload rules run. */
const MAX_LINE_LENGTH = 20_000;
const LONG_LINE_RULES: ReadonlySet<RuleId> = new Set<RuleId>([
  "hardcoded-credentials",
  "supply-chain-risk",
  "agent-config-risk", // a long line must not be a way to hide from these
  "credential-harvesting",
]);

export const SEVERITY_ORDER: Readonly<Record<Severity, number>> = {
  info: 0,
  warn: 1,
  error: 2,
  critical: 3,
};

/**
 * Run the per-file rules on one source text. Shared by the workspace audit
 * and `dcgp guard`, so an edit is judged by exactly the same rules.
 */
export function scanSource(
  rules: readonly Rule[],
  file: string,
  source: string,
  opts: {
    readonly ts?: ReturnType<typeof tryLoadTypeScript>;
    readonly onFinding: (f: Finding, fromAst: boolean) => void;
    readonly onWarning?: (message: string) => void;
    readonly onError: (message: string) => void;
  },
): void {
  const applicable = rules.filter((r) => (r.appliesTo ?? isJsTs)(file));
  if (applicable.length === 0) return;
  const minified = /\.min\.[cm]?js$/.test(file);
  const generated = minified || hasLineLongerThan(source, MAX_LINE_LENGTH);
  if (generated && !minified && applicable.some((r) => !LONG_LINE_RULES.has(r.id))) {
    opts.onWarning?.(`Only secret and malware checks ran on ${file}: it has extremely long lines.`);
  }
  const ts = opts.ts ?? null;
  let tsAst: TsAstHandle | null = null;
  if (ts !== null && !generated && isJsTs(file) && applicable.some((r) => r.ast !== undefined)) {
    tsAst = { sourceFile: parseSourceFile(ts, file, source), ts };
  }
  const ctx = { file, source, tsAst, ignoreDirectives: parseIgnoreDirectives(source) };
  for (const rule of applicable) {
    if (generated && !LONG_LINE_RULES.has(rule.id)) continue;
    try {
      for (const f of rule.regex(ctx)) opts.onFinding(f, false);
      if (rule.ast !== undefined && tsAst !== null) {
        for (const f of rule.ast(ctx)) opts.onFinding(f, true);
      }
    } catch (err) {
      // A rule throwing must never abort the audit, nor pass as "clean".
      opts.onError(`Rule ${rule.id} failed on ${file}: ${errorText(err)}`);
    }
  }
}

/** Redact secrets and strip unprintable text before a finding leaves here. */
export function cleanFinding(f: Finding): Finding {
  return { ...f, message: safeText(f.message), snippet: safeText(f.snippet).slice(0, 160) };
}

export async function auditWorkspace(
  rules: readonly Rule[],
  options: AuditOptions = {},
): Promise<AuditReport> {
  const start = Date.now();
  const dir = resolve(options.dir ?? process.cwd());
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`Not a directory: ${dir}`);
  }

  const warnings: string[] = [];
  let complete = true;
  const incomplete = (message: string): void => {
    warnings.push(message);
    complete = false;
  };

  const untrusted = options.untrusted === true;
  const config: AuditConfig = untrusted
    ? {}
    : loadAuditConfig(dir, (message) => warnings.push(message));
  const enabledRules = rules.filter(
    (r) =>
      (options.rule === undefined || r.id === options.rule) &&
      (options.securityOnly !== true || RULE_META[r.id].category === "security") &&
      !(config.disabled ?? []).includes(r.id),
  );

  const ts = options.noTs === true ? null : tryLoadTypeScript();
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const directivesByFile = new Map<string, readonly IgnoreDirective[]>();
  const currentSecrets = new Set<string>();
  let suppressed = 0;
  let filesScanned = 0;

  const report = (f: Finding, dedupeByLine = false): void => {
    if (!untrusted) {
      const directives = directivesByFile.get(f.file) ?? [];
      const off = (config.perGlob ?? []).some(
        (g) => g.disabled.includes(f.ruleId) && matchesGlobLite(f.file, g.glob),
      );
      if (off || isIgnored(f.ruleId, f.line, directives)) {
        suppressed += 1;
        return;
      }
    }
    const lineKey = `${f.ruleId}|${f.file}|${f.line}`;
    if (dedupeByLine && seen.has(lineKey)) return;
    seen.add(lineKey);
    findings.push(cleanFinding(f));
  };

  const projectRules = enabledRules.filter((r) => r.project !== undefined);
  const projectFiles = new Map<Rule, Map<string, string>>(projectRules.map((r) => [r, new Map()]));
  const manifests = new Map<string, string>();

  const walk = walkSourceFiles(dir, {
    extensions: options.include ?? config.include,
    exclude: [...(options.exclude ?? []), ...(config.exclude ?? [])],
    onWarning: incomplete,
  });

  for (const rel of walk) {
    const abs = join(dir, rel);
    let source: string;
    try {
      const size = lstatSync(abs).size;
      const isManifest = options.online === true && isLockOrManifest(rel);
      if (size > MAX_FILE_SIZE_BYTES * (isManifest ? 10 : 1)) {
        incomplete(`Not scanned (${Math.round(size / 1024 / 1024)} MB, over the size cap): ${rel}`);
        continue;
      }
      source = readFileSync(abs, "utf8");
    } catch {
      incomplete(`Not scanned (unreadable): ${rel}`);
      continue;
    }

    filesScanned += 1;
    if (options.online === true && isLockOrManifest(rel)) manifests.set(rel, source);
    directivesByFile.set(rel, parseIgnoreDirectives(source));
    for (const r of projectRules) {
      if (r.wants?.(rel) === true) projectFiles.get(r)?.set(rel, source);
    }

    if (options.history === true) {
      for (const line of source.split("\n")) {
        for (const d of detectSecrets(line, rel, source)) currentSecrets.add(secretId(d.raw));
      }
    }
    scanSource(enabledRules, rel, source, {
      ts,
      onFinding: report,
      onWarning: (message) => warnings.push(message),
      onError: incomplete,
    });
  }

  const trackedFiles = projectRules.length > 0 ? readTrackedFiles(dir) : null;
  for (const [rule, files] of projectFiles) {
    try {
      const sorted = new Map([...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
      const exists = (rel: string): boolean => existsSync(join(dir, rel));
      for (const f of rule.project?.({ files: sorted, trackedFiles, exists }) ?? []) report(f);
    } catch (err) {
      incomplete(`Rule ${rule.id} failed: ${errorText(err)}`);
    }
  }

  if (options.online === true && options.rule === undefined) {
    const online = await runOnlineChecks(manifests);
    for (const f of online.findings) report(f);
    online.warnings.forEach(incomplete);
  }

  if (options.history === true) {
    if (untrusted) {
      incomplete("Git history was not checked: running git inside an untrusted repo is unsafe.");
    } else {
      const history = await scanHistory(dir, currentSecrets);
      for (const f of history.findings) findings.push(cleanFinding(f));
      history.warnings.forEach(incomplete);
    }
  }

  if (filesScanned === 0) incomplete("No scannable files found. This is not a clean result.");

  const min = options.minSeverity;
  const { fresh, baselined } = withoutBaseline(findings, options.baseline ?? { version: 1, fingerprints: {} });
  const filtered = fresh
    .filter((f) => min === undefined || SEVERITY_ORDER[f.severity] >= SEVERITY_ORDER[min])
    .sort(
      (a, b) =>
        SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity] ||
        (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
        a.line - b.line ||
        a.col - b.col,
    );

  return {
    findings: filtered,
    attackPaths: findAttackPaths(filtered),
    stats: {
      filesScanned,
      rulesRun: enabledRules.length,
      tsAstAvailable: ts !== null,
      elapsedMs: Date.now() - start,
      bySeverity: countBy(filtered, (f) => f.severity),
      byRule: countBy(filtered, (f) => f.ruleId),
      suppressed,
      baselined,
      disabledRules: config.disabled ?? [],
      warnings: warnings.map(safeText),
      complete,
    },
  };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function hasLineLongerThan(source: string, max: number): boolean {
  let start = 0;
  while (start < source.length) {
    const end = source.indexOf("\n", start);
    if ((end === -1 ? source.length : end) - start > max) return true;
    if (end === -1) return false;
    start = end + 1;
  }
  return false;
}

function countBy<T, K extends string>(
  items: readonly T[],
  key: (item: T) => K,
): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const item of items) {
    const k = key(item);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}
