/**
 * File walker for the audit.
 *
 * Mirrors the safety semantics already proven in @dcgp/core's
 * FingerprintEngine.walkFiles (lstat-based symlink protection, ALWAYS_IGNORE
 * directories, depth + count caps) but exposes a simple iterator instead of
 * collecting into a Set.
 */

import { readdirSync, lstatSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { ALWAYS_IGNORE } from "@dcgp/core";
import { isAuditFile } from "./file-kinds";
import { matchesGlobLite } from "./glob";

/** Core skips .vscode, but its tasks.json can auto-run commands on open. */
const IGNORED_DIRS = new Set(ALWAYS_IGNORE.filter((d) => d !== ".vscode"));

const MAX_DEPTH = 16;
const MAX_FILES = 50_000;

export interface WalkOptions {
  /**
   * Suffixes (".ts") or globs ("src/**") to include. Omit to scan every file
   * type the rules understand.
   */
  readonly extensions?: readonly string[];
  /** Globs, or plain substrings when the pattern has no wildcard. */
  readonly exclude?: readonly string[];
  /** Called when the walk could not cover something. */
  readonly onWarning?: (message: string) => void;
}

const DEFAULT_EXTENSIONS: readonly string[] = [
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
];

/**
 * Yields repository-relative file paths (forward-slash form) for every file
 * matching the extension allowlist under `root`. Symlinks are NEVER followed.
 */
export function* walkSourceFiles(
  root: string,
  options: WalkOptions = {},
): Generator<string> {
  let count = 0;
  const exclude = options.exclude ?? [];
  const warn = options.onWarning ?? (() => undefined);
  let capped = false;

  function* walk(dir: string, depth: number): Generator<string> {
    if (depth > MAX_DEPTH) {
      warn(`Not scanned (deeper than ${MAX_DEPTH} levels): ${dir}`);
      return;
    }

    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      warn(`Not scanned (unreadable directory): ${dir}`);
      return;
    }

    for (const entry of entries) {
      if (count >= MAX_FILES) {
        if (!capped) warn(`Stopped after ${MAX_FILES} files; the rest were not scanned.`);
        capped = true;
        return;
      }
      if (IGNORED_DIRS.has(entry)) continue;

      const abs = join(dir, entry);
      let info;
      try {
        info = lstatSync(abs);
      } catch {
        continue;
      }
      if (info.isSymbolicLink()) continue;

      if (info.isDirectory()) {
        yield* walk(abs, depth + 1);
      } else if (info.isFile()) {
        const rel = relative(root, abs).split(sep).join("/");
        if (!isIncluded(rel, options.extensions)) continue;
        if (isExcluded(rel, exclude)) continue;
        count += 1;
        yield rel;
      }
    }
  }

  yield* walk(root, 0);
}

function isIncluded(rel: string, include: readonly string[] | undefined): boolean {
  if (include === undefined) return isAuditFile(rel);
  return include.some((p) => (p.includes("*") ? matchesGlobLite(rel, p) : rel.endsWith(p)));
}

function isExcluded(rel: string, exclude: readonly string[]): boolean {
  for (const pattern of exclude) {
    if (pattern.includes("*") ? matchesGlobLite(rel, pattern) : rel.includes(pattern)) return true;
  }
  return false;
}

export { DEFAULT_EXTENSIONS };
