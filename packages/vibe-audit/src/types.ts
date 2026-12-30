// @dcgp-audit-ignore-file * - this file's prose / fixtures intentionally contain patterns the audit rules detect.
/**
 * Public types for @dcgp/vibe-audit.
 *
 * `Severity` mirrors @dcgp/core's runtime gate severity so audit findings
 * and runtime gate violations share one tier system.
 */

import type { Severity } from "@dcgp/core";

export type { Severity };

export type RuleId =
  | "stub-markers"
  | "type-safety-bypasses"
  | "hardcoded-credentials"
  | "command-injection"
  | "test-theater"
  | "predictable-randomness"
  | "regex-redos-risk"
  | "comment-density-imbalance"
  | "client-exposed-secret"
  | "env-file-exposed"
  | "supabase-rls"
  | "firebase-open-rules"
  | "missing-auth"
  | "unverified-webhook"
  | "sql-injection"
  | "untrusted-input-sink"
  | "unsafe-html-or-eval"
  | "insecure-config"
  | "agent-config-risk"
  | "supply-chain-risk"
  | "ai-endpoint-abuse"
  | "llm-output-sink"
  | "credential-harvesting"
  | "vulnerable-dependency"
  | "suspicious-package";

/**
 * One finding from one rule applied to one file. File paths are repository-
 * relative (forward-slash form) so reports diff cleanly across platforms.
 */
export interface Finding {
  readonly ruleId: RuleId;
  readonly severity: Severity;
  readonly message: string;
  readonly file: string;
  readonly line: number;
  readonly col: number;
  /**
   * The matched text or short context excerpt. The runner redacts secrets and
   * strips control characters. Still untrusted text from the scanned repo.
   */
  readonly snippet: string;
}

/**
 * Inputs a rule receives when scanning a file. Rules are pure functions
 * over this context: no I/O, no globals, no shared state.
 */
export interface RuleContext {
  readonly file: string;
  readonly source: string;
  /** Lazy access to the TypeScript AST when available; null in regex-only mode. */
  readonly tsAst: TsAstHandle | null;
  /** Parsed ignore directives from source comments. */
  readonly ignoreDirectives: readonly IgnoreDirective[];
}

/**
 * Opaque handle to a typescript SourceFile. Rules cast this through
 * `getSourceFile()` to avoid pulling typescript types into the public API
 * surface (typescript is a peer dep, optional).
 */
export interface TsAstHandle {
  /** SourceFile from the typescript compiler API. Typed as unknown for export. */
  readonly sourceFile: unknown;
  /** The typescript module itself, for `forEachChild` and `SyntaxKind` access. */
  readonly ts: unknown;
}

/** Per-file ignore directive parsed from source comments. */
export interface IgnoreDirective {
  /** Either a specific rule id, or "*" for all rules. */
  readonly ruleId: RuleId | "*";
  /** "file" disables for whole file; "next-line" disables only the line below. */
  readonly scope: "file" | "next-line";
  /** Line number of the directive comment (1-based). */
  readonly line: number;
}

/** Inputs for a project-level rule: needs several files to reach a verdict. */
export interface ProjectContext {
  /** Sources of every file the rule asked for via `wants`, sorted by path. */
  readonly files: ReadonlyMap<string, string>;
  /** Paths in the git index, or null when unknown (no repo / unreadable). */
  readonly trackedFiles: ReadonlySet<string> | null;
  /** True when a repository-relative path exists on disk. */
  exists(rel: string): boolean;
}

/** A rule definition. Most rules need only `regex`; AST rules also set `ast`. */
export interface Rule {
  readonly id: RuleId;
  readonly severity: Severity;
  readonly description: string;
  /**
   * The regex-mode detector. Always present so the rule degrades gracefully
   * when typescript is not installed.
   */
  regex(ctx: RuleContext): readonly Finding[];
  /**
   * Optional AST-mode detector. Used when `ctx.tsAst !== null`. May produce
   * findings the regex pass cannot see; should NOT duplicate regex findings.
   */
  ast?(ctx: RuleContext): readonly Finding[];
  /** Which files the per-file detectors see. Default: JS/TS sources only. */
  appliesTo?(file: string): boolean;
  /** Project-level detector; receives the files selected by `wants`. */
  project?(ctx: ProjectContext): readonly Finding[];
  wants?(file: string): boolean;
}

/** Inputs to the top-level auditor. */
export interface AuditOptions {
  /** Directory to scan. Default: cwd. */
  readonly dir?: string;
  /** Restrict to a single rule id. Default: all enabled rules. */
  readonly rule?: RuleId;
  /** Drop findings below this severity. Default: include all. */
  readonly minSeverity?: Severity;
  /** Force regex-only mode even when typescript is installed. Default: false. */
  readonly noTs?: boolean;
  /**
   * Glob patterns of files to scan. Default: typical source extensions
   * (`**\/*.ts`, `**\/*.tsx`, `**\/*.js`, `**\/*.jsx`, `**\/*.mjs`, `**\/*.cjs`).
   */
  readonly include?: readonly string[];
  /**
   * Glob patterns to exclude on top of the always-ignored directory list.
   * Default: none.
   */
  readonly exclude?: readonly string[];
  /** Run only security rules, skipping code-quality rules. Default: false. */
  readonly securityOnly?: boolean;
  /**
   * Ignore the scanned repo's own audit config and ignore comments. Use when
   * auditing code you do not trust: it could otherwise hide its findings.
   */
  readonly untrusted?: boolean;
  /**
   * Query osv.dev and registry.npmjs.org. Sends dependency names and versions
   * (never source code). Default: false, the audit makes no network calls.
   */
  readonly online?: boolean;
  /**
   * Also search every commit for secrets. Runs the local git binary with
   * hooks, pagers and external diff tools disabled. Refused with `untrusted`.
   */
  readonly history?: boolean;
  /** Known findings to leave out, from `createBaseline`. */
  readonly baseline?: Baseline;
}

/** Accepted findings: fingerprint to number of occurrences. */
export interface Baseline {
  readonly version: 1;
  readonly fingerprints: Readonly<Record<string, number>>;
}

/** Several findings that together form one way in. */
export interface AttackPath {
  readonly title: string;
  readonly severity: Severity;
  /** What an attacker does, in order, in plain words. */
  readonly steps: readonly string[];
  /** `file:line rule` references to the findings involved. */
  readonly evidence: readonly string[];
  /** The one change that breaks the path. */
  readonly breakIt: string;
}

/** Audit run result. */
export interface AuditReport {
  readonly findings: readonly Finding[];
  readonly attackPaths?: readonly AttackPath[];
  readonly stats: {
    readonly filesScanned: number;
    readonly rulesRun: number;
    readonly tsAstAvailable: boolean;
    readonly elapsedMs: number;
    readonly bySeverity: Readonly<Record<Severity, number>>;
    readonly byRule: Readonly<Partial<Record<RuleId, number>>>;
    /** Findings hidden by the repo's own ignore comments. */
    readonly suppressed?: number;
    /** Findings left out because the baseline already lists them. */
    readonly baselined?: number;
    /** Rules the repo's own config turned off for the whole scan. */
    readonly disabledRules?: readonly RuleId[];
    /** Anything not checked: skipped files, rule crashes, network failures. */
    readonly warnings?: readonly string[];
    /** False when part of the requested audit could not be completed. */
    readonly complete?: boolean;
  };
}

/** Project-level config from `.dcgp/audit.config.json`. */
export interface AuditConfig {
  /** Disable specific rules entirely for the whole repo. */
  readonly disabled?: readonly RuleId[];
  /** Disable rules per glob pattern. */
  readonly perGlob?: readonly { readonly glob: string; readonly disabled: readonly RuleId[] }[];
  /** Override the default include/exclude globs. */
  readonly include?: readonly string[];
  readonly exclude?: readonly string[];
}
