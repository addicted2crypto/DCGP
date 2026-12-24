// @dcgp-audit-ignore-file * - this file defines the patterns the audit rules detect.
/**
 * Rules for apps that call a language model. Mapped to the OWASP Top 10 for
 * LLM Applications 2026 (LLM06 Unbounded Consumption, LLM10 Improper Output
 * Handling).
 */

import type { Finding, Rule, RuleContext } from "../types";
import { isJsTs, isPython, isTest } from "../file-kinds";
import { findingAt, onCommentLine } from "./scan";
import { isOpenEntryPoint } from "./server-endpoints";

export const MODEL_CALL =
  /\b(?:streamText|generateText|generateObject|streamObject|generateImage|generateSpeech)\s*\(|\.(?:chat\.completions|messages|responses|images)\.(?:create|stream|generate)\s*\(|\.generateContent(?:Stream)?\s*\(/;
const ABUSE_CONTROL = /rate[-_ ]?limit|botid|turnstile|captcha|arcjet|throttl|quota/i;

export function isUnmeteredModelEndpoint(file: string, source: string): boolean {
  return isOpenEntryPoint(file, source) && MODEL_CALL.test(source) && !ABUSE_CONTROL.test(source);
}

export const aiEndpointAbuseRule: Rule = {
  id: "ai-endpoint-abuse",
  severity: "error",
  description: "AI endpoint open to anyone with no login, bot check or rate limit: strangers can spend your AI budget.",
  appliesTo: (file) => isJsTs(file) && !isTest(file),
  regex(ctx: RuleContext): readonly Finding[] {
    if (!isUnmeteredModelEndpoint(ctx.file, ctx.source)) return [];
    const call = MODEL_CALL.exec(ctx.source);
    return [
      findingAt("ai-endpoint-abuse", "error", "Public AI endpoint with no visible login, bot check or rate limit. Anyone can run up your AI bill or resell your access.", ctx.file, ctx.source, call?.index ?? 0),
    ];
  },
};

/** Expressions that hold text a model produced. */
const MODEL_TEXT = String.raw`(?:\.choices\[0\]\.message|\.content\[0\]\.text|\.output_text\b|\.candidates\[0\])`;
const MODEL_RESULT = String.raw`await\s+(?:generateText|generateObject|[\w.]+\.(?:chat\.completions|messages|responses)\.create|[\w.]+\.generateContent)\s*\(`;

export const llmOutputSinkRule: Rule = {
  id: "llm-output-sink",
  severity: "error",
  description: "Text produced by a language model is executed, used as SQL, or rendered as raw HTML.",
  appliesTo: (file) => (isJsTs(file) || isPython(file)) && !isTest(file),
  regex(ctx: RuleContext): readonly Finding[] {
    const { file, source } = ctx;
    const names = new Set<string>();
    for (const m of source.matchAll(new RegExp(String.raw`(?:^|[\s;])(?:const\s+|let\s+|var\s+)?(\w+)\s*(?::\s*[\w |]+)?=\s*(?:${MODEL_RESULT}|[^=;\n]{0,120}?${MODEL_TEXT})`, "gm"))) {
      if (m[1] !== undefined) names.add(m[1]);
    }
    for (const m of source.matchAll(new RegExp(String.raw`\{([^{}=]{1,200})\}\s*=\s*${MODEL_RESULT}`, "g"))) {
      for (const part of (m[1] ?? "").split(",")) {
        const name = /(\w+)\s*$/.exec(part.trim())?.[1];
        if (name !== undefined && name !== "usage" && name !== "finishReason") names.add(name);
      }
    }
    if (names.size === 0) return [];
    const value = String.raw`(?:${[...names].slice(0, 100).join("|")})\b(?:\.[\w.]+|\[\d+\])*\s*[,;)}\n]`;
    const sinks: [string, Finding["severity"], string][] = [
      [String.raw`(?<![.\w])(?:eval|exec|execSync|new\s+Function|os\.system|subprocess\.\w+|vm\.runIn\w+)\s*\(\s*${value}`, "critical", "Model output is executed. Anyone who can influence the prompt can run code on your server."],
      [String.raw`\.(?:query|execute|raw|unsafe|\$queryRawUnsafe|\$executeRawUnsafe)\s*\(\s*${value}`, "error", "Model output is run as SQL. A prompt injection becomes a database breach."],
      [String.raw`(?:__html\s*:|\.innerHTML\s*=)\s*${value}`, "error", "Model output is rendered as raw HTML. A prompt injection becomes XSS."],
    ];
    const out: Finding[] = [];
    for (const [re, severity, message] of sinks) {
      for (const m of source.matchAll(new RegExp(re, "g"))) {
        if (!onCommentLine(source, m.index)) out.push(findingAt("llm-output-sink", severity, message, file, source, m.index));
      }
    }
    return out;
  },
};
