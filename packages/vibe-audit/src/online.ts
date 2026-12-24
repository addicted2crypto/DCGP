/**
 * Opt-in network checks (`--online`). Sends dependency names and versions,
 * never source code, to two public services:
 *   - api.osv.dev: known vulnerabilities and known-malicious packages
 *   - registry.npmjs.org: whether each direct npm dependency exists, and its age
 *
 * Live lookups instead of a bundled list, because advisories change weekly.
 * Every failure is returned as a warning so a dead network cannot look clean.
 */
import type { Severity } from "@dcgp/core";
import type { Finding } from "./types";
import { baseName } from "./file-kinds";
import { isLockfile, parseLockfile, type LockedPackage } from "./lockfiles";
import { compareVersions } from "./semver";

const OSV = "https://api.osv.dev/v1";
const NPM = "https://registry.npmjs.org";
const TIMEOUT_MS = 20_000;
const CONCURRENCY = 12;
const NEW_PACKAGE_DAYS = 30;

export const isLockOrManifest = (file: string): boolean =>
  isLockfile(file) || baseName(file) === "package.json";

interface OsvEvent {
  readonly introduced?: string;
  readonly fixed?: string;
}
export interface OsvVuln {
  readonly id: string;
  readonly aliases?: readonly string[];
  readonly summary?: string;
  readonly withdrawn?: string;
  readonly database_specific?: { readonly severity?: string };
  readonly affected?: readonly {
    readonly package?: { readonly name?: string; readonly ecosystem?: string };
    readonly ranges?: readonly { readonly type?: string; readonly events?: readonly OsvEvent[] }[];
  }[];
}

export interface OnlineResult {
  readonly findings: Finding[];
  readonly warnings: string[];
}

export async function runOnlineChecks(
  manifests: ReadonlyMap<string, string>,
  fetcher: typeof fetch = fetch,
): Promise<OnlineResult> {
  const findings: Finding[] = [];
  const warnings: string[] = [];
  const packages: LockedPackage[] = [];
  for (const [file, source] of manifests) {
    if (!isLockfile(file)) continue;
    try {
      const parsed = parseLockfile(file, source);
      if (parsed.length === 0) warnings.push(`No pinned versions could be read from ${file}; it was not checked for known vulnerabilities.`);
      packages.push(...parsed);
    } catch {
      warnings.push(`Could not parse ${file}; it was not checked for known vulnerabilities.`);
    }
  }
  if (packages.length === 0) warnings.push("No lockfile versions found, so dependencies were not checked for known vulnerabilities.");

  const direct = directDependencies(manifests, warnings);
  const [vulns, registry] = await Promise.all([
    checkVulnerabilities(packages, new Set(direct.keys()), fetcher),
    checkRegistry(direct, fetcher),
  ]);
  findings.push(...vulns.findings, ...registry.findings);
  warnings.push(...vulns.warnings, ...registry.warnings);
  return { findings, warnings };
}

async function checkVulnerabilities(
  all: readonly LockedPackage[],
  direct: ReadonlySet<string>,
  fetcher: typeof fetch,
): Promise<OnlineResult> {
  const findings: Finding[] = [];
  const warnings: string[] = [];
  const unique = [...new Map(all.map((p) => [`${p.file}|${p.ecosystem}|${p.name}|${p.version}`, p])).values()];
  const idsByPackage = new Map<LockedPackage, Set<string>>();

  for (let i = 0; i < unique.length; i += 1000) {
    let pending = unique.slice(i, i + 1000).map((pkg) => ({ pkg, token: undefined as string | undefined }));
    while (pending.length > 0) {
      try {
        const body = JSON.stringify({
          queries: pending.map(({ pkg, token }) => ({
            package: { name: pkg.name, ecosystem: pkg.ecosystem },
            version: pkg.version,
            ...(token === undefined ? {} : { page_token: token }),
          })),
        });
        const res = (await getJson(fetcher, `${OSV}/querybatch`, { method: "POST", body })) as {
          results?: ({ vulns?: { id: string }[]; next_page_token?: string } | null)[];
        };
        if (res.results?.length !== pending.length) throw new Error("unexpected response");
        const next: typeof pending = [];
        pending.forEach(({ pkg }, n) => {
          const r = res.results?.[n];
          const ids = idsByPackage.get(pkg) ?? new Set<string>();
          for (const v of r?.vulns ?? []) ids.add(v.id);
          if (ids.size > 0) idsByPackage.set(pkg, ids);
          if (r?.next_page_token !== undefined && r.next_page_token !== "") next.push({ pkg, token: r.next_page_token });
        });
        pending = next;
      } catch (err) {
        warnings.push(`osv.dev lookup failed for ${pending.length} packages: ${text(err)}`);
        break;
      }
    }
  }

  const details = new Map<string, OsvVuln>();
  const ids = [...new Set([...idsByPackage.values()].flatMap((s) => [...s]))];
  let failed = 0;
  await mapLimit(ids, async (id) => {
    try {
      details.set(id, (await getJson(fetcher, `${OSV}/vulns/${encodeURIComponent(id)}`)) as OsvVuln);
    } catch {
      failed += 1;
      details.set(id, { id }); // still reported, with unknown severity
    }
  });
  if (failed > 0) warnings.push(`Details unavailable for ${failed} advisories; they are reported with unknown severity.`);

  for (const [pkg, set] of idsByPackage) {
    const f = summarize(pkg, [...set].flatMap((id) => details.get(id) ?? []), direct.has(pkg.name));
    if (f !== null) findings.push(f);
  }
  return { findings, warnings };
}

const SEVERITY: Readonly<Record<string, Severity>> = {
  CRITICAL: "critical",
  HIGH: "error",
  MODERATE: "warn",
  LOW: "info",
};
const RANK: readonly Severity[] = ["info", "warn", "error", "critical"];

/** One finding per package version: worst severity, count, one upgrade target. */
export function summarize(
  pkg: LockedPackage,
  vulns: readonly OsvVuln[],
  isDirect = false,
): Finding | null {
  const live = vulns.filter((v) => v.withdrawn === undefined);
  if (live.length === 0) return null;
  const base = { file: pkg.file, line: 1, col: 1, snippet: `${pkg.name}@${pkg.version}` };
  const malicious = live.find((v) => v.id.startsWith("MAL-"));
  if (malicious !== undefined) {
    return {
      ...base,
      ruleId: "suspicious-package",
      severity: "critical",
      message: `${pkg.name}@${pkg.version} is a known malicious package (${malicious.id}). Remove it and rotate every credential on machines that installed it.`,
    };
  }
  const severityOf = (v: OsvVuln): Severity => SEVERITY[v.database_specific?.severity ?? ""] ?? "warn";
  const sorted = [...live].sort((a, b) => RANK.indexOf(severityOf(b)) - RANK.indexOf(severityOf(a)));
  const worst = sorted[0];
  if (worst === undefined) return null;
  const fixes = live.map((v) => fixFor(pkg, v));
  const known = fixes.filter((f): f is string => f !== null).sort(compareVersions);
  const target = known[known.length - 1];
  const unfixed = fixes.length - known.length;
  const names = sorted.slice(0, 3).map((v) => v.aliases?.find((a) => a.startsWith("CVE-")) ?? v.id);
  return {
    ...base,
    ruleId: "vulnerable-dependency",
    severity: severityOf(worst),
    message:
      `${pkg.name}@${pkg.version}: ${live.length} known ${live.length === 1 ? "vulnerability" : "vulnerabilities"}${isDirect ? ", direct dependency" : ""}. ` +
      `Worst: ${worst.summary ?? worst.id}. ` +
      (target === undefined ? "No fixed version listed. " : `Upgrade to ${target} or later. `) +
      (target !== undefined && unfixed > 0 ? `${unfixed} have no listed fix. ` : "") +
      `(${names.join(", ")}${sorted.length > 3 ? ", ..." : ""})`,
  };
}

/** The fix that closes the range containing the installed version. */
function fixFor(pkg: LockedPackage, vuln: OsvVuln): string | null {
  for (const a of vuln.affected ?? []) {
    if (a.package?.name?.toLowerCase() !== pkg.name.toLowerCase()) continue;
    for (const r of a.ranges ?? []) {
      if (r.type === "GIT") continue;
      let introduced: string | undefined;
      for (const e of r.events ?? []) {
        if (e.introduced !== undefined) introduced = e.introduced;
        if (e.fixed === undefined || introduced === undefined) continue;
        if (compareVersions(pkg.version, introduced) >= 0 && compareVersions(pkg.version, e.fixed) < 0) return e.fixed;
      }
    }
  }
  return null;
}

/** Registry dependencies declared in any package.json, mapped to that file. */
function directDependencies(
  manifests: ReadonlyMap<string, string>,
  warnings: string[],
): ReadonlyMap<string, string> {
  const direct = new Map<string, string>();
  const own = new Set<string>();
  for (const [file, source] of manifests) {
    if (baseName(file) !== "package.json") continue;
    try {
      const pkg = JSON.parse(source) as Record<string, unknown> | null;
      if (typeof pkg?.name === "string") own.add(pkg.name);
      for (const group of ["dependencies", "devDependencies", "optionalDependencies"]) {
        for (const [name, range] of Object.entries((pkg?.[group] ?? {}) as Record<string, unknown>)) {
          // Only plain registry ranges; workspace:, file:, git and aliases differ.
          if (typeof range === "string" && !/[:/]/.test(range) && !direct.has(name)) direct.set(name, file);
        }
      }
    } catch {
      warnings.push(`Could not parse ${file}; its dependencies were not checked against the registry.`);
    }
  }
  for (const name of own) direct.delete(name);
  return direct;
}

async function checkRegistry(
  direct: ReadonlyMap<string, string>,
  fetcher: typeof fetch,
): Promise<OnlineResult> {
  const findings: Finding[] = [];
  const warnings: string[] = [];
  let failed = 0;
  await mapLimit([...direct], async ([name, file]) => {
    const add = (severity: Severity, message: string): void => {
      findings.push({ ruleId: "suspicious-package", severity, message, file, line: 1, col: 1, snippet: name });
    };
    try {
      const res = await fetcher(`${NPM}/${name.replace("/", "%2f")}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 404) {
        await res.body?.cancel();
        add("error", `${name} is not on the public npm registry. Either it is private, or an AI invented it and anyone can register that name.`);
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const doc = (await res.json()) as { time?: { created?: string } };
      const days = (Date.now() - Date.parse(doc.time?.created ?? "")) / 86_400_000;
      if (days < NEW_PACKAGE_DAYS) add("warn", `${name} was first published ${Math.floor(days)} days ago.`);
    } catch {
      failed += 1;
    }
  });
  if (failed > 0) warnings.push(`npm registry lookup failed for ${failed} packages.`);
  return { findings, warnings };
}

async function getJson(fetcher: typeof fetch, url: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetcher(url, {
    ...init,
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function mapLimit<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let item = items[next++]; item !== undefined; item = items[next++]) await work(item);
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
}

const text = (err: unknown): string => (err instanceof Error ? err.message : String(err));
