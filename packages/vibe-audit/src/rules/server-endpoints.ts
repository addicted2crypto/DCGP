// @dcgp-audit-ignore-file * - this file defines the patterns the audit rules detect.
/**
 * Rules about server entry points: Next.js route handlers, API routes and
 * server actions with no visible auth check, and webhooks that skip signature
 * verification. These are file-level heuristics: they see that no check is
 * present, not whether a present check is correct.
 */

import type { Finding, Rule, RuleContext } from "../types";
import { isJsTs, isTest } from "../file-kinds";
import { findingAt } from "./scan";
import { isUnmeteredModelEndpoint } from "./ai-app";

const ROUTE = /(?:^|\/)app\/(?:.*\/)?route\.[jt]sx?$|(?:^|\/)pages\/api\/.*\.[jt]sx?$/;
const MUTATING_EXPORT =
  /\bexport\s+(?:async\s+)?(?:function|const)\s+(POST|PUT|PATCH|DELETE)\b/g;
const AUTH_EVIDENCE =
  /\b(?:auth|getAuth|getServerSession|getSession|getUser|getClaims|getToken|currentUser|userId|isAuthenticated|isAdmin|authorization|jwtVerify|constructEvent|timingSafeEqual|\w*_SECRET|x-api-key|(?:require|assert|ensure|check|with|validate|verify|authenticate|protected)(?:Auth|User|Session|Admin|Token|Request|Signature|Login|Role|Permission|Procedure|ApiKey)\w*)\b/i;
/** Endpoints that are public because they establish the session. */
const PUBLIC_BY_DESIGN = /\/(?:auth|login|logout|signin|sign-in|signup|sign-up|register|callback|health|healthz)\b/i;

/** A Next.js route, API route or Supabase edge function with no auth in sight. */
export function isOpenEntryPoint(file: string, source: string): boolean {
  const isEntry = ROUTE.test(file) || /(?:^|\/)supabase\/functions\/[^/]+\/index\.ts$/.test(file);
  return isEntry && !PUBLIC_BY_DESIGN.test(file) && !/webhook/i.test(file) && !AUTH_EVIDENCE.test(source);
}

export const missingAuthRule: Rule = {
  id: "missing-auth",
  severity: "warn",
  description:
    "Server route or server action that changes state with no visible authentication check in the file.",
  appliesTo: (file) => isJsTs(file) && !isTest(file),
  regex(ctx: RuleContext): readonly Finding[] {
    const { file, source } = ctx;
    if (AUTH_EVIDENCE.test(source)) return [];
    if (isUnmeteredModelEndpoint(file, source)) return []; // ai-endpoint-abuse says it better
    const isRoute = ROUTE.test(file);

    if (isRoute && !PUBLIC_BY_DESIGN.test(file) && !/webhook/i.test(file)) {
      const exported = [...source.matchAll(MUTATING_EXPORT)];
      const first = exported[0];
      if (first !== undefined) {
        const methods = [...new Set(exported.map((m) => m[1]))].join(", ");
        return [findingAt("missing-auth", "warn", `${methods} handler with no visible authentication check.`, file, source, first.index)];
      }
      const cron = /(?:^|\/)cron\//.test(file) ? /\bexport\s+(?:async\s+)?function\s+GET\b/.exec(source) : null;
      if (cron !== null) {
        return [findingAt("missing-auth", "warn", "Cron endpoint anyone can trigger: no CRON_SECRET check.", file, source, cron.index)];
      }
      const legacy = file.includes("pages/api/") ? /\bexport\s+default\b/.exec(source) : null;
      if (legacy !== null && /\breq\.body\b/.test(source)) {
        return [findingAt("missing-auth", "warn", "API route reads a request body with no visible authentication check.", file, source, legacy.index)];
      }
    }

    if (/^\s*["']use server["']/.test(source.replace(/^(?:\s*\/\/[^\n]*\n|\s*\/\*[\s\S]*?\*\/)*/, ""))) {
      const action = /\bexport\s+(?:async\s+function|const)\s+(\w+)/.exec(source);
      if (action !== null) {
        return [findingAt("missing-auth", "warn", `Server action ${action[1] ?? ""} is a public endpoint with no visible authentication check.`, file, source, action.index)];
      }
    }
    return [];
  },
};

export const unverifiedWebhookRule: Rule = {
  id: "unverified-webhook",
  severity: "error",
  description: "Webhook endpoint that acts on the body without verifying the sender's signature.",
  appliesTo: (file) => isJsTs(file) && !isTest(file) && /webhook/i.test(file),
  regex(ctx: RuleContext): readonly Finding[] {
    const { file, source } = ctx;
    if (/constructEvent|signature|hmac|timingSafeEqual|svix|verif(?:y|ied)|_SECRET\b/i.test(source)) return [];
    const handler = /\bexport\s+(?:async\s+)?(?:function|const)\s+POST\b|\.post\s*\(|\bDeno\.serve\s*\(|\bexport\s+default\s+(?:async\s+)?function\b/.exec(source);
    if (handler === null) return [];
    return [findingAt("unverified-webhook", "error", "Webhook handler never verifies a signature, so anyone can forge events such as a successful payment.", file, source, handler.index)];
  },
};
