// @dcgp-audit-ignore-file * - this file defines the patterns the audit rules detect.
/** Rule: insecure-config. Protections switched off, usually to make an error go away. */

import type { Finding, Rule, RuleContext } from "../types";
import { baseName, isCode, isPython, isTest } from "../file-kinds";
import { findingAt, scanPatterns, type Pattern } from "./scan";

const COMMON: readonly Pattern[] = [
  { re: /\brejectUnauthorized\s*:\s*false\b/g, severity: "error", message: "TLS certificate checks are disabled: traffic can be intercepted." },
  { re: /\bNODE_TLS_REJECT_UNAUTHORIZED\b["'\]]*\s*[:=]\s*["']?0/g, severity: "error", message: "TLS certificate checks are disabled for the whole process." },
  { re: /\balgorithms?\s*[:=]\s*\[?\s*["']none["']/gi, severity: "critical", message: "Accepts unsigned JWTs (alg none): anyone can forge a session." },
  { re: /\bhttpOnly\s*:\s*false\b/g, severity: "warn", message: "Cookie readable by JavaScript, so any XSS can steal it." },
  { re: /\bignoreBuildErrors\s*:\s*true\b/g, severity: "warn", message: "Type errors are ignored at build time, so broken code ships." },
  { re: /\bdangerouslyAllowSVG\s*:\s*true\b/g, severity: "warn", message: "SVG through the Next.js image optimizer: linked to a 2026 remote code execution advisory (GHSA-2464-fhr4-w9xw). Turn off or upgrade Next.js." },
  { re: /\bhostname\s*:\s*["']\*\*?["']/g, severity: "warn", message: "Image optimizer accepts any host, so it can be used as an open proxy." },
  { re: /\bcreateHash\s*\(\s*["'](?:md5|sha1|sha256)["']\s*\)\s*\.update\s*\(\s*\w*(?:password|passwd|pwd)/gi, severity: "error", message: "Password hashed with a fast hash. Use argon2, scrypt or bcrypt." },
];
const PYTHON: readonly Pattern[] = [
  { re: /\bverify\s*=\s*False\b/g, severity: "error", message: "TLS certificate checks are disabled: traffic can be intercepted." },
  { re: /\bdebug\s*=\s*True\b|^DEBUG\s*=\s*True\b/gm, severity: "warn", message: "Debug mode: exposes source and, in Flask, a remote console if deployed." },
  { re: /\bhashlib\.(?:md5|sha1|sha256)\s*\(\s*\w*(?:password|passwd|pwd)/gi, severity: "error", message: "Password hashed with a fast hash. Use argon2, scrypt or bcrypt." },
];

export const insecureConfigRule: Rule = {
  id: "insecure-config",
  severity: "error",
  description: "A security protection is disabled: TLS checks, CORS, JWT algorithms, cookies, debug mode.",
  appliesTo: (file) =>
    (isCode(file) && !isTest(file)) || /(?:^|\/)supabase\/config\.toml$/.test(file) || baseName(file) === "vercel.json",
  regex(ctx: RuleContext): readonly Finding[] {
    const { file, source } = ctx;
    if (file.endsWith(".toml")) {
      return scanPatterns("insecure-config", file, source, [
        { re: /^\s*verify_jwt\s*=\s*false/gm, severity: "warn", message: "Edge function is callable without a login. Confirm it does its own check (for example a webhook signature)." },
      ]);
    }
    const out = scanPatterns("insecure-config", file, source, isPython(file) ? [...COMMON, ...PYTHON] : COMMON);

    const credentials = /\bcredentials\s*:\s*true\b|Allow-Credentials["']?\s*[,:]\s*["']true|allow_credentials\s*=\s*True/i.test(source);
    const cors = [
      { re: /Allow-Origin["']\s*[,:]\s*(?:req(?:uest)?\.headers|origin\b)/gi, reflected: true },
      { re: /\borigin\s*:\s*true\b/g, reflected: true },
      { re: /Allow-Origin["']\s*[,:]\s*["']\*["']|\borigin\s*:\s*["']\*["']|allow_origins\s*=\s*\[\s*["']\*["']/gi, reflected: false },
    ];
    for (const { re, reflected } of cors) {
      for (const m of source.matchAll(re)) {
        const severity = credentials ? "error" : reflected ? "warn" : "info";
        const message = credentials
          ? "CORS allows any site together with credentials: any page can act as your logged-in user."
          : "CORS allows any site to read responses. Fine only for a public API.";
        out.push(findingAt("insecure-config", severity, message, file, source, m.index));
      }
    }
    return out;
  },
};
