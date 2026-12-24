/**
 * Search every commit for secrets. Deleting a key from the code does not
 * remove it from git, and a public repo's history is public too.
 *
 * Runs the local git binary, with everything a repo's config could use to
 * execute a program switched off. Still not used on untrusted repos.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import type { Finding } from "./types";
import { baseName } from "./file-kinds";
import { detectSecrets, SKIP_FILES } from "./rules/hardcoded-credentials";

const TIME_LIMIT_MS = 5 * 60_000;
const MAX_LINE = 100_000;

export const secretId = (raw: string): string => createHash("sha256").update(raw).digest("hex");

export interface HistoryResult {
  readonly findings: Finding[];
  readonly warnings: string[];
}

/** `current` holds secretId() of secrets already reported from the files. */
export async function scanHistory(
  dir: string,
  current: ReadonlySet<string>,
  timeLimitMs = TIME_LIMIT_MS,
): Promise<HistoryResult> {
  const findings: Finding[] = [];
  const warnings: string[] = [];
  const seen = new Set(current);
  const args = [
    "--no-pager",
    ...["core.fsmonitor=false", "core.hooksPath=/dev/null", "log.showSignature=false", "protocol.allow=never"].flatMap((c) => ["-c", c]),
    "log", "--all", "--no-ext-diff", "--no-textconv", "--no-show-signature", "--no-color",
    "--diff-filter=AMR", "-p", "-U0", "--relative", "--date=short", "--format=%x00%h %ad",
  ];
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1", GIT_OPTIONAL_LOCKS: "0" };
  const git = spawn("git", args, { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });

  let stderr = "";
  git.stderr.on("data", (d: Buffer) => {
    if (stderr.length < 2000) stderr += d.toString("utf8");
  });
  const exit = new Promise<number | null>((done) => {
    git.on("error", () => done(null));
    git.on("close", (code) => done(code));
  });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    git.kill();
  }, timeLimitMs);

  let commit = "";
  let file = "";
  let inHeader = false;
  let longLines = 0;
  for await (const line of createInterface({ input: git.stdout, crlfDelay: Infinity })) {
    if (line.startsWith("\0")) {
      commit = line.slice(1);
    } else if (line.startsWith("diff --git ")) {
      inHeader = true;
      file = "";
    } else if (inHeader && line.startsWith("+++ ")) {
      file = line.slice(4).replace(/^"?b\//, "").replace(/"$/, "");
    } else if (line.startsWith("@@")) {
      inHeader = false;
    } else if (!inHeader && line.startsWith("+") && file !== "" && !SKIP_FILES.test(baseName(file))) {
      if (line.length > MAX_LINE) {
        longLines += 1;
        continue;
      }
      for (const s of detectSecrets(line.slice(1), file, line)) {
        if (s.severity === "info") continue;
        const id = secretId(s.raw);
        if (seen.has(id)) continue;
        seen.add(id);
        findings.push({
          ruleId: "hardcoded-credentials",
          severity: s.severity,
          message: `${s.description} (${s.id}) in git history, commit ${commit}. Not in the files scanned today, but anyone with the repo can still read it.`,
          file,
          line: 1,
          col: 1,
          snippet: line.slice(1 + Math.max(0, s.index - 40), 1 + s.index + s.raw.length + 40).trim(),
        });
      }
    }
  }
  const code = await exit;
  clearTimeout(timer);
  if (timedOut) warnings.push(`Git history scan stopped after ${Math.round(timeLimitMs / 1000)} seconds; older commits were not checked.`);
  else if (code === null) warnings.push("Git history was not checked: git is not installed.");
  else if (code !== 0) warnings.push(`Git history was not checked: ${stderr.trim().split("\n")[0] ?? "git failed"}`);
  if (longLines > 0) warnings.push(`Git history: ${longLines} extremely long lines were not checked.`);
  return { findings, warnings };
}
