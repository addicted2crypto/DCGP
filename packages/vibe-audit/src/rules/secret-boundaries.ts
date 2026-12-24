// @dcgp-audit-ignore-file * - this file defines the patterns the audit rules detect.
/**
 * Rules about secrets crossing a boundary: into the browser bundle
 * (client-exposed-secret) or into git (env-file-exposed).
 */

import type { Finding, ProjectContext, Rule, RuleContext } from "../types";
import { isCode, isEnvFile, isJsTs } from "../file-kinds";
import { findingAt, onCommentLine } from "./scan";

const PUBLIC_PREFIX = "(?:NEXT_PUBLIC|NUXT_PUBLIC|VITE|EXPO_PUBLIC|REACT_APP|GATSBY|(?:(?<=env\\.)|(?<=^))PUBLIC)";
const PUBLIC_SECRET = new RegExp(
  `\\b${PUBLIC_PREFIX}_(?:[A-Z0-9_]*(?:SECRET|SERVICE_ROLE|PRIVATE_KEY|PASSWORD|DATABASE_URL|ADMIN_KEY)[A-Z0-9_]*|(?:[A-Z0-9]+_)*(?:OPENAI|ANTHROPIC|CLAUDE|GEMINI|GROQ|MISTRAL|OPENROUTER|RESEND|SENDGRID|TWILIO)_(?:[A-Z0-9]+_)*(?:KEY|TOKEN))\\b`,
  "gm",
);
const SERVER_ONLY = /\bSUPABASE_SERVICE_ROLE(?:_KEY)?\b|\bSUPABASE_SECRET_KEY\b|\bservice_role\b/g;

export const clientExposedSecretRule: Rule = {
  id: "client-exposed-secret",
  severity: "critical",
  description:
    "A server-only secret is exposed to the browser through a public env prefix, a client component, or an SDK browser override.",
  appliesTo: (file) => isCode(file) || /(?:^|\/)\.env[^/]*$/.test(file),
  regex(ctx: RuleContext): readonly Finding[] {
    const out: Finding[] = [];
    const add = (severity: Finding["severity"], message: string, index: number): void => {
      if (onCommentLine(ctx.source, index)) return;
      out.push(findingAt("client-exposed-secret", severity, message, ctx.file, ctx.source, index));
    };
    for (const m of ctx.source.matchAll(PUBLIC_SECRET)) {
      add("critical", `${m[0]} has a public prefix, so its value is bundled into browser code.`, m.index);
    }
    for (const m of ctx.source.matchAll(/\bdangerouslyAllowBrowser\s*:\s*true\b/g)) {
      add("critical", "dangerouslyAllowBrowser ships your AI provider key to every visitor.", m.index);
    }
    if (isJsTs(ctx.file) && /^\s*["']use client["']/m.test(ctx.source.slice(0, 2000))) {
      for (const m of ctx.source.matchAll(SERVER_ONLY)) {
        add("critical", "Supabase service-role credential referenced in a client component.", m.index);
      }
    }
    return out;
  },
};

export const envFileExposedRule: Rule = {
  id: "env-file-exposed",
  severity: "critical",
  description: "A .env file with real values is committed to git, or is not covered by .gitignore.",
  regex: () => [],
  wants: (file) => isEnvFile(file),
  project(ctx: ProjectContext): readonly Finding[] {
    const out: Finding[] = [];
    for (const [file, source] of ctx.files) {
      if (!/^\s*(?:export\s+)?[A-Za-z_]\w*\s*=\s*\S/m.test(source)) continue;
      if (ctx.trackedFiles?.has(file) !== true) continue;
      out.push({
        ruleId: "env-file-exposed",
        severity: "critical",
        message: "This .env file is tracked by git, so its values are in the repository history.",
        file,
        line: 1,
        col: 1,
        snippet: "(values not shown)",
      });
    }
    return out;
  },
};
