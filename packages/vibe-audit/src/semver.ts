/** Minimal semver ordering: enough to pick upgrade targets, no ranges. */
export function compareVersions(a: string, b: string): number {
  const [aMain = "", aPre = ""] = splitPre(a);
  const [bMain = "", bPre = ""] = splitPre(b);
  const byMain = compareParts(aMain.split("."), bMain.split("."));
  if (byMain !== 0) return byMain;
  if (aPre === bPre) return 0;
  if (aPre === "") return 1;
  if (bPre === "") return -1;
  return compareParts(aPre.split("."), bPre.split("."));
}

function splitPre(v: string): string[] {
  const clean = v.replace(/^v/, "").replace(/\+.*$/, "");
  const i = clean.indexOf("-");
  return i === -1 ? [clean] : [clean.slice(0, i), clean.slice(i + 1)];
}

function compareParts(a: readonly string[], b: readonly string[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? "0";
    const y = b[i] ?? "0";
    const nx = /^\d+$/.test(x) ? Number(x) : NaN;
    const ny = /^\d+$/.test(y) ? Number(y) : NaN;
    if (Number.isNaN(nx) && Number.isNaN(ny)) {
      if (x !== y) return x < y ? -1 : 1;
    } else if (Number.isNaN(nx)) return 1;
    else if (Number.isNaN(ny)) return -1;
    else if (nx !== ny) return nx < ny ? -1 : 1;
  }
  return 0;
}
