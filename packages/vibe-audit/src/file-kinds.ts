/** File classification shared by the walker and the rules. */

const JS_TS = /\.(?:[cm]?[jt]s|[jt]sx)$/;

export const baseName = (file: string): string => file.slice(file.lastIndexOf("/") + 1);
export const isJsTs = (file: string): boolean => JS_TS.test(file);
export const isPython = (file: string): boolean => file.endsWith(".py");
export const isCode = (file: string): boolean =>
  isJsTs(file) || isPython(file) || /\.(?:vue|svelte|astro)$/.test(file);
export const isTest = (file: string): boolean =>
  /(?:^|\/)(?:tests?|__tests__|fixtures|e2e)\/|\.(?:test|spec)\.|(?:^|\/)test_[^/]*\.py$/.test(file);

/** `.env`, `.env.local`, ... but not the committed-on-purpose templates. */
export const isEnvTemplate = (file: string): boolean =>
  /^\.env\.(?:.*\.)?(?:example|sample|template|dist|defaults)$/.test(baseName(file));
export const isEnvFile = (file: string): boolean =>
  /^\.env(?:\.|$)/.test(baseName(file)) && !isEnvTemplate(file);

/** Instruction files AI coding agents load automatically. */
export const isAgentInstructions = (file: string): boolean =>
  /^(?:AGENTS|CLAUDE|GEMINI|SKILL)(?:\.local)?\.md$/i.test(baseName(file)) ||
  /^\.(?:cursorrules|clinerules|windsurfrules)$/.test(baseName(file)) ||
  file.endsWith(".mdc") ||
  /(?:^|\/)\.github\/(?:copilot-instructions\.md|instructions\/.*\.md)$/.test(file) ||
  /(?:^|\/)\.(?:claude|cursor|windsurf|clinerules|opencode)\/.*\.md$/.test(file);

/** Everything the auditor reads. Kept to files at least one rule can use. */
export function isAuditFile(file: string): boolean {
  return (
    isCode(file) ||
    isAgentInstructions(file) ||
    /\.(?:sql|rules|json|jsonc|toml|ya?ml)$/.test(file) ||
    /^(?:\.env.*|\.npmrc|Dockerfile.*|requirements.*\.txt|yarn\.lock|uv\.lock|poetry\.lock)$/.test(
      baseName(file),
    )
  );
}
