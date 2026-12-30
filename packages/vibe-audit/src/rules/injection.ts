// @dcgp-audit-ignore-file * - this file defines the patterns the audit rules detect.
/**
 * Injection rules. Regex plus a one-file, one-hop view of request input: a
 * variable assigned from the request, then handed to a dangerous call. Flows
 * through helpers or other files are missed; use Semgrep or CodeQL for those.
 */

import type { Finding, Rule, RuleContext } from "../types";
import { isCode, isJsTs, isPython, isTest } from "../file-kinds";
import { findingAt, onCommentLine, scanPatterns, type Pattern } from "./scan";

const SQL = /\b(?:select\s[\s\S]{1,400}\sfrom\s|insert\s+into\s|update\s+\S+\s+set\s|delete\s+from\s|drop\s+table\s)/i;
const SQL_CALL = "(?:query|execute|exec|raw|unsafe|prepare|run|all|get|\\$queryRawUnsafe|\\$executeRawUnsafe)";

export const sqlInjectionRule: Rule = {
  id: "sql-injection",
  severity: "error",
  description: "SQL built by string interpolation or concatenation instead of bound parameters.",
  appliesTo: (file) => (isJsTs(file) || isPython(file)) && !isTest(file),
  regex(ctx: RuleContext): readonly Finding[] {
    const { file, source } = ctx;
    const out: Finding[] = [];
    const add = (message: string, index: number): void => {
      if (!onCommentLine(source, index)) out.push(findingAt("sql-injection", "error", message, file, source, index));
    };
    if (isPython(file)) {
      for (const m of source.matchAll(/\.(?:execute|executemany|executescript|raw|text)\s*\(\s*f("{3}|'{3}|"|')([\s\S]{0,2000}?)\1/g)) {
        if (SQL.test(m[2] ?? "") && (m[2] ?? "").includes("{")) add("SQL query built with an f-string.", m.index);
      }
      for (const m of source.matchAll(/\.execute\s*\(\s*(["'])([^\n]{0,500}?)\1\s*(?:%\s*[\w(]|\.format\s*\(|\+\s*\w)/g)) {
        if (SQL.test(m[2] ?? "")) add("SQL query built with string formatting.", m.index);
      }
      return out;
    }
    const template = new RegExp(`(?:\\.|\\b)${SQL_CALL}\\s*(?:<[^>\\n]{0,80}>)?\\(\\s*\`([^\`]{0,2000})\``, "g");
    for (const m of source.matchAll(template)) {
      const body = m[1] ?? "";
      if (body.includes("${") && SQL.test(body)) add("SQL query interpolates values into the query text.", m.index);
    }
    const concat = new RegExp(`\\.${SQL_CALL}\\s*\\(\\s*(["'])([^\\n]{0,500}?)\\1\\s*\\+\\s*\\w`, "g");
    for (const m of source.matchAll(concat)) {
      if (SQL.test(m[2] ?? "")) add("SQL query built by string concatenation.", m.index);
    }
    return out;
  },
};

const REQUEST_VALUE =
  "(?:\\breq(?:uest)?\\.(?:query|body|params|args|form|GET|POST)\\b|\\bsearchParams\\.get\\s*\\(|\\bformData\\.get\\s*\\(|\\bawait\\s+req(?:uest)?\\.json\\s*\\()";

interface Sink {
  readonly call: string;
  readonly severity: Finding["severity"];
  readonly message: string;
  /** Sink only matters on a server. */
  readonly serverOnly: boolean;
}

const SINKS: readonly Sink[] = [
  {
    call: "(?<![.\\w])(?:fetch|got|axios(?:\\.\\w+)?|requests\\.\\w+|httpx\\.\\w+|urlopen)",
    severity: "error",
    message: "Server fetches a URL taken from the request (SSRF): callers can reach internal services and cloud metadata.",
    serverOnly: true,
  },
  {
    call: "(?<!\\w)(?:NextResponse\\.redirect|Response\\.redirect|res\\.redirect|redirect)",
    severity: "warn",
    message: "Redirects to a URL taken from the request (open redirect), useful for phishing and token theft.",
    serverOnly: false,
  },
  {
    call: "(?<!\\w)(?:fs\\.)?(?:readFile|readFileSync|createReadStream|writeFile|writeFileSync|unlink|unlinkSync|sendFile|send_file)",
    severity: "error",
    message: "File path taken from the request (path traversal).",
    serverOnly: true,
  },
  {
    call: "(?<![.\\w])(?:exec|execSync|eval|os\\.system)",
    severity: "critical",
    message: "Request input is executed as code or as a shell command.",
    serverOnly: true,
  },
];

export const untrustedInputSinkRule: Rule = {
  id: "untrusted-input-sink",
  severity: "error",
  description:
    "Request input flows directly into an outbound request, redirect, file path or code execution.",
  appliesTo: (file) => (isJsTs(file) || isPython(file)) && !isTest(file),
  regex(ctx: RuleContext): readonly Finding[] {
    const { file, source } = ctx;
    const isClient = /^\s*["']use client["']/m.test(source.slice(0, 2000));
    const tainted = new Set<string>();
    for (const m of source.matchAll(new RegExp(`(?:^|[\\s;(])(?:const\\s+|let\\s+|var\\s+)?(\\w+)\\s*(?::\\s*[\\w |]+)?=\\s*[^=;\\n]{0,80}?${REQUEST_VALUE}`, "gm"))) {
      if (m[1] !== undefined) tainted.add(m[1]);
    }
    for (const m of source.matchAll(new RegExp(`\\{([^{}=]{1,300})\\}\\s*=\\s*[^;\\n]{0,40}?${REQUEST_VALUE}`, "g"))) {
      for (const part of (m[1] ?? "").split(",")) {
        const name = /(\w+)\s*(?:=.*)?$/.exec(part.trim())?.[1];
        if (name !== undefined) tainted.add(name);
      }
    }
    const names = [...tainted].slice(0, 200);
    const variable = names.length > 0 ? `|(?:new\\s+URL\\(\\s*)?(?:${names.join("|")})(?:\\.\\w+)?\\s*[,)]` : "";
    const out: Finding[] = [];
    for (const sink of SINKS) {
      if (sink.serverOnly && isClient) continue;
      const call = new RegExp(`${sink.call}\\s*\\(\\s*(?:[^,)\\n]{0,80}?${REQUEST_VALUE}${variable})`, "g");
      for (const m of source.matchAll(call)) {
        if (!onCommentLine(source, m.index)) {
          out.push(findingAt("untrusted-input-sink", sink.severity, sink.message, file, source, m.index));
        }
      }
    }
    return out;
  },
};

const JS_UNSAFE: readonly Pattern[] = [
  {
    re: /\.(?:innerHTML|outerHTML)\s*=(?!=)\s*(?!["'][^"'\n]*["']\s*;?\s*$|``)/gm,
    severity: "warn",
    message: "Assigns a dynamic value to innerHTML (XSS if any part comes from a user or an LLM).",
  },
  { re: /\bv-html\s*=|\{@html\s/g, severity: "warn", message: "Renders raw HTML (XSS if any part comes from a user or an LLM)." },
  { re: /(?<![.\w])eval\s*\(\s*(?!["'][^"'\n]*["']\s*\))/g, severity: "error", message: "eval of a dynamic value." },
  { re: /\bnew\s+Function\s*\(\s*(?!["'][^"'\n]*["']\s*\))/g, severity: "error", message: "new Function compiles a dynamic value as code." },
];
const PY_UNSAFE: readonly Pattern[] = [
  { re: /(?<![.\w])(?:eval|exec)\s*\(\s*(?!["'])/g, severity: "error", message: "eval/exec of a dynamic value." },
  { re: /\bpickle\.loads?\s*\(/g, severity: "warn", message: "Unpickling runs code if the data is untrusted." },
  { re: /\byaml\.load\s*\((?![^\n]*Safe)/g, severity: "warn", message: "yaml.load without SafeLoader can run code. Use yaml.safe_load." },
  { re: /\bsubprocess\.\w+\s*\(\s*f["'][^\n]*shell\s*=\s*True/g, severity: "error", message: "Shell command built from an f-string." },
  { re: /\bos\.system\s*\(\s*f["']/g, severity: "error", message: "Shell command built from an f-string." },
  { re: /\brender_template_string\s*\(\s*(?!["'])/g, severity: "error", message: "Template compiled from a dynamic string (server-side template injection)." },
];

export const unsafeHtmlOrEvalRule: Rule = {
  id: "unsafe-html-or-eval",
  severity: "error",
  description: "Dynamic value rendered as raw HTML, evaluated as code, or unsafely deserialized.",
  appliesTo: (file) => isCode(file) && !isTest(file),
  regex(ctx: RuleContext): readonly Finding[] {
    const { file, source } = ctx;
    if (isPython(file)) return scanPatterns("unsafe-html-or-eval", file, source, PY_UNSAFE);
    const sanitizes = /dompurify|sanitize-?html|\bsanitize\w*\s*\(/i.test(source);
    const out = scanPatterns("unsafe-html-or-eval", file, source, sanitizes ? JS_UNSAFE.slice(2) : JS_UNSAFE);
    if (!sanitizes) {
      for (const m of source.matchAll(/dangerouslySetInnerHTML\s*=\s*\{\s*\{\s*__html\s*:\s*([^\n]{0,200})/g)) {
        const value = m[1] ?? "";
        if (/^(?:["'][^"']*["']|`[^`$]*(?:`|$)|JSON\.stringify)/.test(value)) continue;
        out.push(findingAt("unsafe-html-or-eval", "warn", "dangerouslySetInnerHTML with an unsanitized value (XSS if any part comes from a user or an LLM).", file, source, m.index));
      }
    }
    return out;
  },
};
