// @dcgp-audit-ignore-file hardcoded-credentials - defines the credential shapes themselves.
/**
 * Secret shapes and redaction. One table drives both detection and redaction
 * so a report can never print a credential the auditor knows how to spot.
 */

export interface SecretPattern {
  readonly id: string;
  readonly re: RegExp;
  readonly description: string;
}

export const SECRET_PATTERNS: readonly SecretPattern[] = [
  { id: "anthropic-key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g, description: "Anthropic API key" },
  { id: "openrouter-key", re: /\bsk-or-v1-[A-Za-z0-9]{32,}/g, description: "OpenRouter API key" },
  {
    id: "openai-key",
    re: /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}|\bsk-[A-Za-z0-9]{20,}\b/g,
    description: "OpenAI-style API key",
  },
  { id: "aws-access-key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, description: "AWS access key id" },
  {
    id: "aws-secret-key",
    re: /aws_secret_access_key\s*[:=]\s*["']?[A-Za-z0-9/+=]{40}\b["']?/gi,
    description: "AWS secret access key",
  },
  {
    id: "github-token",
    re: /\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_[A-Za-z0-9_]{22,}/g,
    description: "GitHub token",
  },
  { id: "gitlab-token", re: /\bglpat-[A-Za-z0-9_-]{20,}/g, description: "GitLab access token" },
  { id: "google-api-key", re: /\bAIza[0-9A-Za-z_-]{35}/g, description: "Google API key" },
  { id: "stripe-live-key", re: /\b[sr]k_live_[A-Za-z0-9]{10,}/g, description: "Stripe live secret key" },
  { id: "stripe-webhook-secret", re: /\bwhsec_[A-Za-z0-9+/=]{24,}/g, description: "Webhook signing secret" },
  { id: "supabase-secret-key", re: /\bsb_secret_[A-Za-z0-9_-]{16,}/g, description: "Supabase secret key (bypasses RLS)" },
  { id: "slack-token", re: /\bxox[abeprs]-[A-Za-z0-9-]{10,}/g, description: "Slack token" },
  { id: "sendgrid-key", re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g, description: "SendGrid API key" },
  { id: "huggingface-token", re: /\bhf_[A-Za-z]{34}\b/g, description: "Hugging Face token" },
  { id: "npm-token", re: /\bnpm_[A-Za-z0-9]{36}\b/g, description: "npm access token" },
  {
    id: "private-key",
    re: /-----BEGIN (?:[A-Z]+ ){0,3}PRIVATE KEY-----(?=.*[A-Za-z0-9+/=]{16}|\s*$)/g,
    description: "Private key block",
  },
  {
    id: "jwt",
    re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
    description: "JSON Web Token literal",
  },
  {
    id: "connection-string",
    re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^\s:@/"'`]{0,80}:[^\s:@/"'`]{3,200}@[^\s"'`/]{3,200}/g,
    description: "Database URL with an embedded password",
  },
  {
    id: "password-literal",
    re: /\b(?:password|passwd|pwd)["']?\s*[:=]\s*["'][^"'\s]{8,}["']/gi,
    description: "Hardcoded password literal",
  },
  {
    id: "api-key-literal",
    re: /\b(?:api_?key|secret_?key|client_?secret|auth_?token)["']?\s*[:=]\s*["'][A-Za-z0-9_-]{16,}["']/gi,
    description: "Hardcoded api/secret key literal",
  },
  { id: "bearer-token", re: /\bBearer\s+[A-Za-z0-9_.~+/=-]{20,}/g, description: "Bearer token literal" },
];

/** Replace every known secret shape, keeping a short prefix for identification. */
export function redactSecrets(text: string): string {
  let out = text;
  for (const { id, re } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, (m) => {
      const keep = id.endsWith("-literal") || id === "aws-secret-key" ? m.search(/[:=]/) + 1 : 6;
      return `${m.slice(0, keep)}[REDACTED ${id}]`;
    });
  }
  return out;
}

/** Characters that can hide text from a human or drive a terminal. */
const INVISIBLE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]|[\u{e0000}-\u{e007f}]/gu;

/** Make scanned text safe to print: redacted, no control or invisible chars. */
export function safeText(text: string): string {
  return redactSecrets(text).replace(INVISIBLE, "?");
}
