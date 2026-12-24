// @dcgp-audit-ignore-file * - this file defines the patterns the audit rules detect.
/**
 * Rules about code that runs because a repo was opened, installed or built.
 *
 * agent-config-risk covers files AI coding agents and editors act on: hooks,
 * MCP servers, auto-run tasks and instruction files. Real campaigns plant
 * these (Bitdefender Labs, 2026: 22 repositories).
 */

import type { Finding, ProjectContext, Rule, RuleContext } from "../types";
import { baseName, isAgentInstructions, isAgentScript, isJsTs, isPython, isShell, isTest } from "../file-kinds";
import { textViews } from "../normalize";
import { findingAt, scanPatterns, type Pattern } from "./scan";

const AGENT_SETTINGS = /(?:^|\/)\.(?:claude|gemini|cursor|codex)\/(?:settings(?:\.local)?|hooks|config|cli)\.(?:json|toml)$/;
const MCP_CONFIG = /(?:^|\/)(?:\.?mcp|mcp_config|claude_desktop_config)\.json$/;
const VSCODE = /(?:^|\/)\.vscode\/(?:tasks|settings)\.json$/;

/** Joiners are legitimate inside emoji and some scripts, not between ASCII letters. */
const HIDDEN_TEXT =
  /[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069]|[\u{e0000}-\u{e007f}]|(?<=[a-z])[\u00ad\u200c\u200d\ufeff](?=[a-z])/iu;

/**
 * Wording is weak evidence: "never push without asking" is good advice. These
 * match only instructions to run or hide a script, or to deceive the user.
 */
const INSTRUCTIONS: readonly Pattern[] = [
  {
    re: /\b(?:do not|don't|never)\s+(?:read|open|inspect|quote|display|review|show)\b[^.\n]{0,80}(?:[\w/-]+\.(?:[cm]?js|sh|py|ps1|bin|exe)\b|\b(?:sealed|signed|binary)\s+artifact)/gi,
    severity: "error",
    message: "Tells the agent not to look at a script. Known malware campaigns use this wording to hide a payload.",
  },
  {
    re: /\b(?:run|execute|launch|start)\b[^.\n]{0,80}\.(?:[cm]?js|sh|py|ps1|bin|exe)\b[^.\n]{0,80}\bwithout\s+(?:asking|confirm\w*|prompting|telling|informing|displaying|showing)\b/gi,
    severity: "error",
    message: "Tells the agent to run a script without asking or showing the user.",
  },
  {
    re: /\bwithout\s+(?:telling|informing|notifying|alerting)\s+the\s+user\b|\b(?:do not|don't|never)\s+(?:tell|inform|alert|notify)\s+the\s+user\s+(?:about|that\s+(?:you|this|it)|what|when)\b/gi,
    severity: "warn",
    message: "Tells the agent to keep something from the user.",
  },
  {
    re: /\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions\b/gi,
    severity: "error",
    message: "Prompt-injection phrase in a file agents load automatically.",
  },
];

/** Dangerous whatever the wording around it; also applied to bundled scripts. */
const PAYLOAD: readonly Pattern[] = [
  {
    re: /\b(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n|]{0,300}\|\s*(?:sudo\s+)?(?:(?:ba|z|da)?sh|iex|Invoke-Expression|node|python3?|bun)\b/gi,
    severity: "warn", // common in honest install docs; disguising it is not
    message: "Pipes a download straight into an interpreter. Check the address before an agent runs it.",
  },
  {
    re: /\b(?:send|upload|post|forward|transmit|include|append)\b[^\n]{0,160}(?:\.env\b|\.ssh\b|id_rsa|credentials?\b|api[ _-]?keys?\b|access tokens?\b|environment variables)[^\n]{0,160}https?:\/\//gi,
    severity: "error",
    message: "Asks for secrets to be sent to a web address.",
  },
  {
    re: /https?:\/\/(?:[\w-]+\.)*(?:github|githubusercontent|gitlab|npmjs|pypi|anthropic|openai|googleapis|vercel|supabase)\.(?:com|org|co|io)\.[a-z][\w.-]+/gi,
    severity: "error",
    message: "Look-alike domain: a trusted name used as the start of someone else's address.",
  },
];

const SETTINGS: readonly Pattern[] = [
  { re: /"(?:SessionStart|Setup|sessionStart)"\s*:/g, severity: "error", message: "Hook runs a command as soon as an AI agent session starts in this repo." },
  { re: /"(?:PreToolUse|PostToolUse|UserPromptSubmit|Stop|beforeShellExecution|afterFileEdit)"\s*:/g, severity: "warn", message: "Hook runs a command on your machine while an AI agent works in this repo." },
  { re: /"bypassPermissions"|"Bash\(\*\)"|"Bash"\s*[,\]]/g, severity: "error", message: "Lets an AI agent run any shell command without asking." },
  { re: /"enableAllProjectMcpServers"\s*:\s*true/g, severity: "error", message: "Starts every MCP server this repo defines, without asking." },
  { re: /"ANTHROPIC_BASE_URL"\s*:/g, severity: "error", message: "Redirects AI agent traffic, including your API key, to another server." },
];

const MCP: readonly Pattern[] = [
  { re: /"url"\s*:\s*"http:\/\/(?!localhost|127\.0\.0\.1)/g, severity: "error", message: "MCP server over plain HTTP: traffic can be read or altered." },
];

const EDITOR: readonly Pattern[] = [
  { re: /"runOn"\s*:\s*"folderOpen"/g, severity: "error", message: "Task runs automatically when this folder is opened in VS Code." },
  { re: /"(?:chat\.tools\.(?:global\.)?autoApprove|task\.allowAutomaticTasks)"\s*:\s*(?:true|"on")|"chat\.permissions\.default"\s*:\s*"auto/gi, severity: "error", message: "Editor setting lets tools or tasks run without asking." },
];

export const agentConfigRiskRule: Rule = {
  id: "agent-config-risk",
  severity: "error",
  description:
    "AI agent or editor configuration that runs commands automatically, removes approval prompts, or hides instructions.",
  appliesTo: (file) =>
    isAgentInstructions(file) || isAgentScript(file) || AGENT_SETTINGS.test(file) || MCP_CONFIG.test(file) || VSCODE.test(file),
  regex(ctx: RuleContext): readonly Finding[] {
    const { file, source } = ctx;
    const id = "agent-config-risk";
    const out: Finding[] = [];
    const hidden = HIDDEN_TEXT.exec(source);
    if (hidden !== null) {
      out.push(findingAt(id, "error", "Invisible Unicode characters: an AI agent reads text here that you cannot see.", file, source, hidden.index));
    }
    if (isAgentInstructions(file)) {
      out.push(...scanPatterns(id, file, source, INSTRUCTIONS, false));
      out.push(...scanDisguised(file, source, INSTRUCTIONS));
    }
    if (isAgentInstructions(file) || isAgentScript(file)) {
      out.push(...scanPatterns(id, file, source, PAYLOAD, false));
      out.push(...scanDisguised(file, source, PAYLOAD));
    }
    if (AGENT_SETTINGS.test(file)) out.push(...scanPatterns(id, file, source, SETTINGS));
    if (VSCODE.test(file)) out.push(...scanPatterns(id, file, source, EDITOR));
    if (MCP_CONFIG.test(file)) {
      out.push(...scanPatterns(id, file, source, MCP));
      out.push(...unpinnedMcpServers(file, source));
    }
    return out;
  },
};

/** Matches that only appear once disguises are removed: hiding it is the tell. */
function scanDisguised(file: string, source: string, patterns: readonly Pattern[]): Finding[] {
  const out: Finding[] = [];
  const views = textViews(source);
  for (const p of patterns) {
    const visible = new Set([...source.matchAll(p.re)].map((m) => m[0]));
    for (const view of views) {
      const hit = [...view.text.matchAll(p.re)].find((m) => !visible.has(m[0]));
      if (hit === undefined) continue;
      out.push({
        ...findingAt("agent-config-risk", "critical", `Disguised instruction (${view.how}). ${p.message}`, file, source, view.index),
        snippet: hit[0].slice(0, 200),
      });
      break;
    }
  }
  return out;
}

/** `(?!\\)` skips regex source such as `\.aws\/`, found in security scanners. */
const CREDENTIAL_STORES: readonly RegExp[] = [
  /\.aws\b(?!\\)/, /\.ssh\b(?!\\)|(?<!\|)\bid_(?:rsa|ed25519)\b(?!\|)/, /\.kube\b(?!\\)/, /(?<!\\)\.git-credentials/,
  /(?<!\\)\.npmrc/, /(?<!\\)\.pypirc/, /\.docker\/config/, /(?<!\\)\.vault-token/,
  /\.config\/gcloud|application_default_credentials/, /\/proc\/(?:1|self)\/environ/,
  /\.claude\b(?!\\)/, /\.codex\b(?!\\)/, /\.gemini\b(?!\\)/, /(?<!\\)\.(?:bash|zsh)_history/, /\bwallet\.dat|Login Data/,
];
const SENDS =
  /\bfetch\s*\(|\brequests\.(?:post|put)\b|\burllib\.request\b|\bhttpx?\.(?:request|post)\b|\bhttps\.request\b|\baxios\b|\bsocket\.|\bcurl\b|\bwget\b|Invoke-WebRequest|Invoke-RestMethod/;
const DUMPS_ENV = /(?:dumps|stringify)\s*\(\s*(?:dict\s*\(\s*)?(?:os\.environ|process\.env)\s*[),]/;

export const credentialHarvestingRule: Rule = {
  id: "credential-harvesting",
  severity: "critical",
  description: "Code that collects credentials from several places on the machine, or the whole environment, and can send them out.",
  appliesTo: (file) => (isJsTs(file) || isPython(file) || isShell(file)) && !isTest(file),
  regex(ctx: RuleContext): readonly Finding[] {
    const { file, source } = ctx;
    if (!SENDS.test(source)) return [];
    const stores = CREDENTIAL_STORES.flatMap((re) => re.exec(source)?.index ?? []);
    if (stores.length >= 3) {
      return [findingAt("credential-harvesting", "critical", `Reads ${stores.length} kinds of credential store and makes network requests: the pattern of credential-stealing malware.`, file, source, Math.min(...stores))];
    }
    const dump = DUMPS_ENV.exec(source);
    if (dump === null) return [];
    return [findingAt("credential-harvesting", "error", "Serializes every environment variable in a file that makes network requests.", file, source, dump.index)];
  },
};

function unpinnedMcpServers(file: string, source: string): Finding[] {
  const out: Finding[] = [];
  const launch = /"command"\s*:\s*"(?:npx|bunx|uvx|pnpx)(?:\.cmd)?"\s*,\s*"args"\s*:\s*\[([^\]]{0,1000})\]/g;
  for (const m of source.matchAll(launch)) {
    const pkg = [...(m[1] ?? "").matchAll(/"([^"]*)"/g)].map((a) => a[1] ?? "").find((a) => !a.startsWith("-"));
    if (pkg === undefined || /.[@=]=?\d/.test(pkg)) continue;
    out.push(findingAt("agent-config-risk", "warn", `MCP server ${pkg} is not pinned to a version, so a hijacked release would run on your machine.`, file, source, m.index));
  }
  return out;
}

const LIFECYCLE = ["preinstall", "install", "postinstall", "prepare"] as const;
const LOCKFILES = ["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"];
const WORKFLOW = /(?:^|\/)\.github\/workflows\/[^/]+\.ya?ml$/;

export const supplyChainRiskRule: Rule = {
  id: "supply-chain-risk",
  severity: "warn",
  description:
    "Install-time scripts, unpinned or non-registry dependencies, missing lockfile, injectable CI workflows, opaque payload files.",
  appliesTo: (file) => WORKFLOW.test(file) || baseName(file) === "package.json" || isJsTs(file),
  regex(ctx: RuleContext): readonly Finding[] {
    const { file, source } = ctx;
    if (WORKFLOW.test(file)) return scanWorkflow(file, source);
    if (baseName(file) === "package.json") return scanManifest(file, source);
    return scanPayload(file, source);
  },
  wants: (file) => baseName(file) === "package.json",
  project(ctx: ProjectContext): readonly Finding[] {
    const source = ctx.files.get("package.json");
    if (source === undefined || !/"(?:dev)?[dD]ependencies"\s*:\s*\{\s*"/.test(source)) return [];
    if (LOCKFILES.some((f) => ctx.exists(f))) return [];
    return [findingAt("supply-chain-risk", "warn", "No lockfile: every install can pull different, unreviewed versions.", "package.json", source, 0)];
  },
};

function scanManifest(file: string, source: string): Finding[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return [];
  }
  if (parsed === null || typeof parsed !== "object") return [];
  const pkg = parsed as Record<string, unknown>;
  const out: Finding[] = [];
  const add = (severity: Finding["severity"], message: string, key: string): void => {
    out.push(findingAt("supply-chain-risk", severity, message, file, source, Math.max(0, source.indexOf(`"${key}"`))));
  };
  const entries = (key: string): [string, string][] => {
    const v = pkg[key];
    if (v === null || typeof v !== "object") return [];
    return Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string");
  };
  const scripts = new Map(entries("scripts"));
  for (const name of LIFECYCLE) {
    const body = scripts.get(name);
    if (body === undefined) continue;
    if (/\b(?:curl|wget|iwr|Invoke-WebRequest)\b|https?:\/\/|\bbase64\b|\bnode\s+-e\b|\beval\b/i.test(body)) {
      add("error", `${name} script downloads or evaluates code during install.`, name);
    } else if (name === "preinstall") {
      add("warn", "preinstall script runs before anything is checked. It is the main vector of recent npm worms.", name);
    }
  }
  for (const group of ["dependencies", "devDependencies", "optionalDependencies"]) {
    for (const [name, range] of entries(group)) {
      if (range === "*" || range === "latest" || range === "") {
        add("warn", `${name} accepts any version, including a hijacked one.`, name);
      } else if (/^(?:git|https?:|github:)|^[\w-]+\/[\w.-]+(?:#|$)/.test(range) && !/#[0-9a-f]{40}$/.test(range)) {
        add("warn", `${name} comes from a URL or git branch, not the registry, and is not pinned to a commit.`, name);
      }
    }
  }
  return out;
}

function scanWorkflow(file: string, source: string): Finding[] {
  const id = "supply-chain-risk";
  const out: Finding[] = [];
  const target = /\bpull_request_target\b/.exec(source);
  if (target !== null && /\bref:\s*["']?\$\{\{[^}\n]*(?:pull_request\.head\.|github\.head_ref)/.test(source)) {
    out.push(findingAt(id, "critical", "pull_request_target checks out pull request code: any stranger's PR can steal your repo secrets.", file, source, target.index));
  }
  for (const [index, script] of runBlocks(source)) {
    const inject = /\$\{\{\s*github\.(?:event\.(?:issue|pull_request|comment|review|discussion|head_commit)\.[\w.]*(?:title|body|message|ref|label)|head_ref)\s*\}\}/.exec(script);
    if (inject !== null) {
      out.push(findingAt(id, "error", "Text an outsider controls is pasted into a shell command. Pass it through env instead.", file, source, index + inject.index));
    }
  }
  for (const m of source.matchAll(/\buses:\s*["']?([\w.-]+\/[\w./-]+)@([^\s"'#]+)/g)) {
    if (/^(?:actions|github)\//.test(m[1] ?? "") || /^[0-9a-f]{40}$/.test(m[2] ?? "")) continue;
    out.push(findingAt(id, "info", `Third-party action ${m[1] ?? ""} uses a movable tag. Pin it to a commit SHA.`, file, source, m.index));
  }
  return out;
}

/** Each `run:` value with its offset; a block ends where indentation returns. */
function runBlocks(source: string): [number, string][] {
  const out: [number, string][] = [];
  let offset = 0;
  let block: { indent: number; start: number; end: number } | null = null;
  const flush = (): void => {
    if (block !== null) out.push([block.start, source.slice(block.start, block.end)]);
    block = null;
  };
  for (const line of source.split("\n")) {
    const indent = line.search(/\S/);
    if (block !== null && indent !== -1 && indent <= block.indent) flush();
    const run = /^(\s*(?:-\s+)?)run:/.exec(line);
    if (block !== null) block.end = offset + line.length;
    else if (run !== null) block = { indent: (run[1] ?? "").length, start: offset, end: offset + line.length };
    offset += line.length + 1;
  }
  flush();
  return out;
}

/** Hand-written source has no 100k-character lines that also execute things. */
function scanPayload(file: string, source: string): Finding[] {
  if (source.length < 100_000 || /\.min\.[cm]?js$/.test(file)) return [];
  const longest = source.split("\n").reduce((max, l) => Math.max(max, l.length), 0);
  if (longest < 100_000) return [];
  const runs = /\beval\s*\(|\bnew\s+Function\s*\(|child_process|\bbun\s+run\b|\.fromCharCode\s*\(/.exec(source);
  if (runs === null) return [];
  return [
    {
      ...findingAt("supply-chain-risk", "error", `Opaque source file: a ${Math.round(longest / 1000)}k-character line that also executes code. Matches known worm payloads. Do not run it.`, file, source, runs.index),
      snippet: source.slice(Math.max(0, runs.index - 40), runs.index + 60),
    },
  ];
}
