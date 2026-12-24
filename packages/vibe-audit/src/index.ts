/**
 * @dcgp/vibe-audit - public API.
 *
 * Programmatic usage:
 *   import { auditWorkspace, BUILTIN_RULES } from "@dcgp/vibe-audit";
 *   const report = await auditWorkspace(BUILTIN_RULES, { dir: process.cwd() });
 *
 * CLI usage: see `dcgp audit` (provided by @dcgp/cli).
 * MCP usage: see `dcgp_audit_vibe` tool (provided by @dcgp/mcp).
 */

export { auditWorkspace, MAX_FILE_SIZE_BYTES } from "./runner";
export { reviewEdit, type EditVerdict, type ProposedEdit } from "./guard";
export { createBaseline, parseBaseline } from "./baseline";
export { findAttackPaths } from "./attack-paths";
export { formatHtml } from "./formatters/html";
export { formatFixPrompt } from "./formatters/fix-prompt";
export { BUILTIN_RULES } from "./rules";
export { RULE_META, type RuleMeta } from "./rules/meta";
export { redactSecrets } from "./redact";
export { tryLoadTypeScript } from "./ast/ts-loader";
export { walkSourceFiles, DEFAULT_EXTENSIONS } from "./file-walker";
export { loadAuditConfig, parseIgnoreDirectives, isIgnored } from "./config";

export { formatJson } from "./formatters/json";
export { formatTty } from "./formatters/tty";
export { formatMarkdown } from "./formatters/markdown";
export { formatSarif } from "./formatters/sarif";

export type {
  Finding,
  Rule,
  ProjectContext,
  RuleId,
  RuleContext,
  Severity,
  AuditOptions,
  AuditReport,
  AuditConfig,
  AttackPath,
  Baseline,
  IgnoreDirective,
  TsAstHandle,
} from "./types";
