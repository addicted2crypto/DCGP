// @dcgp-audit-ignore-file * - this file defines the patterns the audit rules detect.
/**
 * Database access-control rules for the two backends AI app builders use most.
 *
 * supabase-rls reads migrations as one ordered history, so RLS enabled in a
 * later file counts. It cannot see changes made in the Supabase dashboard:
 * run Supabase's own Security Advisor as well. Checks follow its lint set.
 */

import type { Finding, ProjectContext, Rule, RuleContext } from "../types";
import { baseName } from "../file-kinds";
import { findingAt, scanPatterns, stripSqlComments } from "./scan";

const IDENT = `(?:"[^"\\n]{1,128}"|[A-Za-z_][\\w$]*)`;
const NAME = `((?:${IDENT}\\s*\\.\\s*)?${IDENT})`;
const re = (body: string): RegExp => new RegExp(body, "gi");

const TABLE_EVENTS = re(
  `\\bcreate\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${NAME}` +
    `|\\balter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${NAME}\\s+(enable|force|disable)\\s+row\\s+level\\s+security` +
    `|\\bdrop\\s+table\\s+(?:if\\s+exists\\s+)?${NAME}`,
);
const POLICY = re(`\\bcreate\\s+policy\\s+${IDENT}\\s+on\\s+${NAME}([^;]{0,2000});`);
const ALWAYS_TRUE = /\b(?:using|with\s+check)\s*\(\s*\(?\s*true\s*\)?\s*\)/i;

function normalize(name: string): string {
  const parts = name.split(".").map((p) => p.trim().replace(/^"|"$/g, ""));
  return parts.length === 1 ? `public.${parts[0] ?? ""}`.toLowerCase() : parts.join(".").toLowerCase();
}

export const supabaseRlsRule: Rule = {
  id: "supabase-rls",
  severity: "critical",
  description:
    "Supabase table reachable through the public API without row level security, or with a policy that lets everyone in.",
  regex: () => [],
  wants: (file) => file.endsWith(".sql") || baseName(file) === "package.json",
  project(ctx: ProjectContext): readonly Finding[] {
    const sql = [...ctx.files].filter(([f]) => f.endsWith(".sql"));
    const usesSupabase =
      sql.some(([f, s]) => /(?:^|\/)supabase\//.test(f) || /\bauth\.uid\s*\(/i.test(s)) ||
      [...ctx.files].some(([f, s]) => baseName(f) === "package.json" && s.includes('"@supabase/'));
    if (!usesSupabase) return []; // plain Postgres has no public API to protect

    const out: Finding[] = [];
    const open = new Map<string, { file: string; source: string; index: number }>();
    let dynamicRls = false;

    for (const [file, raw] of sql) {
      const source = stripSqlComments(raw);
      const add = (severity: Finding["severity"], message: string, index: number): void => {
        out.push(findingAt("supabase-rls", severity, message, file, raw, index));
      };
      if (/\b(?:execute|format)\b[^;]{0,300}enable\s+row\s+level\s+security/i.test(source)) dynamicRls = true;

      for (const m of source.matchAll(TABLE_EVENTS)) {
        if (m[1] !== undefined) {
          const t = normalize(m[1]);
          if (t.startsWith("public.") && !open.has(t)) open.set(t, { file, source: raw, index: m.index });
        } else if (m[2] !== undefined) {
          const t = normalize(m[2]);
          if (m[3]?.toLowerCase() === "disable") {
            if (t.startsWith("public.")) open.set(t, { file, source: raw, index: m.index });
          } else open.delete(t);
        } else if (m[4] !== undefined) open.delete(normalize(m[4]));
      }

      for (const m of source.matchAll(POLICY)) {
        const table = m[1] ?? "";
        const body = m[2] ?? "";
        if (/\bto\s+"?(?:service_role|postgres)"?\b/i.test(body)) continue;
        if (/user_metadata/i.test(body)) {
          add("critical", `Policy on ${table} trusts user_metadata, which users can edit themselves. Use app_metadata.`, m.index);
        }
        if (!ALWAYS_TRUE.test(body)) continue;
        const command = /\bfor\s+(select|insert|update|delete|all)\b/i.exec(body)?.[1]?.toLowerCase() ?? "all";
        if (command === "select") {
          add("info", `Policy on ${table} lets everyone it applies to read every row. Fine only for public data.`, m.index);
        } else {
          add("critical", `Policy on ${table} allows ${command === "all" ? "every operation" : command} with an always-true condition.`, m.index);
        }
      }

      for (const seg of source.matchAll(/\bcreate\s+(?:or\s+replace\s+)?function\b(?:(?!\bcreate\s+(?:or\s+replace\s+)?function\b)[\s\S]){0,20000}/gi)) {
        if (/\bsecurity\s+definer\b/i.test(seg[0]) && !/\bset\s+"?search_path"?/i.test(seg[0])) {
          add("warn", "SECURITY DEFINER function without a fixed search_path runs with owner rights and can be hijacked. Add: set search_path = ''.", seg.index);
        }
      }
    }

    for (const [table, at] of open) {
      out.push(
        findingAt(
          "supabase-rls",
          dynamicRls ? "warn" : "critical",
          dynamicRls
            ? `No explicit RLS statement for ${table}. A migration enables RLS dynamically; confirm it covers this table.`
            : `Table ${table} has row level security off: anyone with your public key can read and write it.`,
          at.file,
          at.source,
          at.index,
        ),
      );
    }
    return out;
  },
};

export const firebaseOpenRulesRule: Rule = {
  id: "firebase-open-rules",
  severity: "critical",
  description: "Firebase security rules allow public or any-signed-in-user access.",
  appliesTo: (file) => file.endsWith(".rules") || baseName(file) === "database.rules.json",
  regex(ctx: RuleContext): readonly Finding[] {
    return scanPatterns("firebase-open-rules", ctx.file, ctx.source, [
      {
        re: /\ballow\s+[a-z, ]*\b(?:write|create|update|delete)\b[a-z, ]*(?:;|:\s*if\s+true\b)/g,
        severity: "critical",
        message: "Anyone on the internet can write here.",
      },
      {
        re: /\ballow\s+(?:(?:read|get|list)[, ]*)+(?:;|:\s*if\s+true\b)/g,
        severity: "warn",
        message: "Anyone on the internet can read here. Fine only for public data.",
      },
      {
        re: /\ballow\s+[a-z, ]+:\s*if\s+request\.time\s*</g,
        severity: "critical",
        message: "Test-mode rule: open to everyone until the date passes, then locks everyone out.",
      },
      {
        re: /\ballow\s+[a-z, ]*\b(?:write|update|delete)\b[a-z, ]*:\s*if\s+request\.auth\s*!=\s*null\s*;/g,
        severity: "error",
        message: "Any signed-in user can modify anyone's data: there is no owner check.",
      },
      {
        re: /"\.write"\s*:\s*(?:true|"true")/g,
        severity: "critical",
        message: "Realtime Database is writable by anyone.",
      },
      {
        re: /"\.read"\s*:\s*(?:true|"true")/g,
        severity: "error",
        message: "Realtime Database is readable by anyone.",
      },
    ]);
  },
};
