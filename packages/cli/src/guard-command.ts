/**
 * dcgp guard - reads one Claude Code PreToolUse event on stdin and refuses an
 * edit that would introduce a security problem.
 *
 * Exit 2 blocks the edit and shows stderr to the agent. Exit 0 allows it.
 * Any other failure exits 1, which Claude Code reports but does not block on:
 * a broken guard should be visible without stopping all work.
 */
import { readFileSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { BUILTIN_RULES, reviewEdit } from "@dcgp/vibe-audit";

interface HookEvent {
  readonly hook_event_name?: string;
  readonly cwd?: string;
  readonly tool_name?: string;
  readonly tool_input?: Readonly<Record<string, unknown>>;
}

export function runGuard(input: string): { code: number; stderr: string } {
  const event = JSON.parse(input) as HookEvent;
  const tool = event.tool_input ?? {};
  const path = tool.file_path;
  if (event.hook_event_name !== "PreToolUse" || typeof path !== "string") return { code: 0, stderr: "" };

  const root = resolve(process.env.CLAUDE_PROJECT_DIR ?? event.cwd ?? process.cwd());
  const abs = resolve(event.cwd ?? root, path);
  const before = readText(abs);
  const after = applyEdit(event.tool_name ?? "", tool, before);
  if (after === null) return { code: 0, stderr: "" };

  const rel = relative(root, abs);
  const file = (rel.startsWith("..") || isAbsolute(rel) ? abs : rel).split(sep).join("/");
  const verdict = reviewEdit(BUILTIN_RULES, { file, before, after });
  return verdict.blocking.length === 0
    ? { code: 0, stderr: "" }
    : { code: 2, stderr: `${verdict.reason}\n` };
}

function applyEdit(tool: string, input: Readonly<Record<string, unknown>>, before: string): string | null {
  if (tool === "Write") return typeof input.content === "string" ? input.content : null;
  if (tool !== "Edit") return null;
  const { old_string: from, new_string: to } = input;
  if (typeof from !== "string" || typeof to !== "string") return null;
  if (from === "") return before === "" ? to : null;
  // Files on Windows may use CRLF while the agent sends LF.
  const text = before.includes(from) ? before : before.replace(/\r\n/g, "\n");
  if (!text.includes(from)) return null; // the edit tool will reject it itself
  return input.replace_all === true ? text.split(from).join(to) : text.replace(from, () => to);
}

function readText(path: string): string {
  if (statSync(path, { throwIfNoEntry: false })?.isFile() !== true) return "";
  return readFileSync(path, "utf8");
}

/** Settings block for .claude/settings.json. Exec form: no shell quoting. */
export function guardSettings(cliPath: string): string {
  return JSON.stringify(
    {
      hooks: {
        PreToolUse: [
          {
            matcher: "Write|Edit",
            hooks: [{ type: "command", command: "node", args: [cliPath, "guard"], timeout: 30 }],
          },
        ],
      },
    },
    null,
    2,
  );
}
