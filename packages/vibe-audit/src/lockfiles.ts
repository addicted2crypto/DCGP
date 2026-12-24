/** Extract exact package versions from lockfiles. No package manager is run. */
import { baseName } from "./file-kinds";

export interface LockedPackage {
  readonly ecosystem: "npm" | "PyPI";
  readonly name: string;
  readonly version: string;
  /** Lockfile the version came from. */
  readonly file: string;
}

const PARSERS: Readonly<Record<string, (source: string) => [string, string][]>> = {
  "package-lock.json": parseNpm,
  "npm-shrinkwrap.json": parseNpm,
  "pnpm-lock.yaml": parsePnpm,
  "yarn.lock": parseYarn,
  "uv.lock": parsePythonLock,
  "poetry.lock": parsePythonLock,
};

const isRequirements = (file: string): boolean => /^requirements.*\.txt$/.test(baseName(file));
export const isLockfile = (file: string): boolean =>
  baseName(file) in PARSERS || isRequirements(file);

export function parseLockfile(file: string, source: string): LockedPackage[] {
  const name = baseName(file);
  const parse = isRequirements(file) ? parseRequirements : PARSERS[name];
  if (parse === undefined) return [];
  const python = isRequirements(file) || name === "uv.lock" || name === "poetry.lock";
  return parse(source).map(([pkg, version]) => ({
    ecosystem: python ? "PyPI" : "npm",
    name: pkg,
    version,
    file,
  }));
}

function parseNpm(source: string): [string, string][] {
  const lock = JSON.parse(source) as {
    packages?: Record<string, { version?: string; link?: boolean; name?: string }>;
    dependencies?: Record<string, unknown>;
  };
  const out: [string, string][] = [];
  if (lock.packages !== undefined) {
    for (const [path, p] of Object.entries(lock.packages)) {
      const at = path.lastIndexOf("node_modules/");
      if (at === -1 || p.link === true || p.version === undefined) continue;
      out.push([p.name ?? path.slice(at + "node_modules/".length), p.version]);
    }
    return out;
  }
  const visit = (deps: Record<string, unknown>): void => {
    for (const [name, raw] of Object.entries(deps)) {
      const d = raw as { version?: string; dependencies?: Record<string, unknown> };
      if (d.version !== undefined && /^\d/.test(d.version)) out.push([name, d.version]);
      if (d.dependencies !== undefined) visit(d.dependencies);
    }
  };
  visit(lock.dependencies ?? {});
  return out;
}

function parsePnpm(source: string): [string, string][] {
  const start = source.search(/^packages:/m);
  if (start === -1) return [];
  const rest = source.slice(start + 9);
  const end = rest.search(/^\S/m);
  const section = end === -1 ? rest : rest.slice(0, end);
  return [...section.matchAll(/^ {2}['"]?\/?((?:@[^@/\s]+\/)?[^@/\s'"]+)@(\d[^('":\s]*)/gm)].map((m) => [
    m[1] ?? "",
    m[2] ?? "",
  ]);
}

function parseYarn(source: string): [string, string][] {
  return [
    ...source.matchAll(/^"?((?:@[^@/\s"]+\/)?[^@\s"]+)@[^\n]*:\r?\n\s+version:? "?(\d[^"\s]*)"?/gm),
  ].map((m) => [m[1] ?? "", m[2] ?? ""]);
}

function parsePythonLock(source: string): [string, string][] {
  return [
    ...source.matchAll(/^\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = "([^"]+)"/gm),
  ].map((m) => [m[1] ?? "", m[2] ?? ""]);
}

function parseRequirements(source: string): [string, string][] {
  return [...source.matchAll(/^([A-Za-z0-9._-]+)(?:\[[^\]\n]*\])?\s*==\s*([^\s;#,]+)/gm)].map((m) => [
    m[1] ?? "",
    m[2] ?? "",
  ]);
}
