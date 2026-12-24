/** Shared glob-lite matcher: `*` within a segment, `**` across segments. */
export function matchesGlobLite(path: string, glob: string): boolean {
  if (glob.length > 512) return false;
  const body = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*\//g, "\u0001")
    .replace(/\*\*/g, "\u0002")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]")
    .replace(/\u0001/g, "(?:.*/)?")
    .replace(/\u0002/g, ".*");
  return new RegExp(`^${body}$`).test(path);
}
