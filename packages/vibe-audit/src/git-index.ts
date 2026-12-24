/**
 * Read tracked paths straight from `.git/index`. No git process is spawned:
 * running git inside an untrusted repo can execute that repo's own config.
 */
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function readTrackedFiles(root: string): ReadonlySet<string> | null {
  try {
    const path = join(root, ".git", "index");
    const info = lstatSync(path);
    if (!info.isFile() || info.size > 100 * 1024 * 1024) return null;
    return parseGitIndex(readFileSync(path));
  } catch {
    return null;
  }
}

export function parseGitIndex(buf: Buffer): ReadonlySet<string> | null {
  if (buf.length < 12 || buf.toString("latin1", 0, 4) !== "DIRC") return null;
  const version = buf.readUInt32BE(4);
  if (version !== 2 && version !== 3) return null; // v4 prefix-compresses names
  const count = buf.readUInt32BE(8);
  const out = new Set<string>();
  let at = 12;
  for (let i = 0; i < count; i++) {
    if (at + 62 > buf.length) return null;
    const extended = version === 3 && (buf.readUInt16BE(at + 60) & 0x4000) !== 0;
    const nameStart = at + (extended ? 64 : 62);
    const nameEnd = buf.indexOf(0, nameStart);
    if (nameEnd === -1) return null;
    out.add(buf.toString("utf8", nameStart, nameEnd));
    at += Math.ceil((nameEnd - at + 1) / 8) * 8;
  }
  return out;
}
