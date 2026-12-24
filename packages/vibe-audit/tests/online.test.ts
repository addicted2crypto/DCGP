import { describe, it, expect } from "vitest";
import { runOnlineChecks, summarize, type OsvVuln } from "../src/online";
import { parseLockfile } from "../src/lockfiles";
import { compareVersions } from "../src/semver";

const versions = (file: string, source: string): string[] =>
  parseLockfile(file, source).map((p) => `${p.ecosystem}:${p.name}@${p.version}`);

describe("lockfile parsing", () => {
  it("reads npm, pnpm, yarn, uv and requirements", () => {
    expect(
      versions("package-lock.json", JSON.stringify({ packages: { "": { version: "1.0.0" }, "node_modules/a/node_modules/@s/b": { version: "2.0.0" }, "node_modules/w": { link: true } } })),
    ).toEqual(["npm:@s/b@2.0.0"]);
    expect(
      versions("pnpm-lock.yaml", "packages:\n\n  '@s/a@1.2.3':\n    resolution: {}\n\n  b@4.0.0(peer@1.0.0):\n    x: 1\n\nsnapshots:\n\n  c@9.9.9:\n"),
    ).toEqual(["npm:@s/a@1.2.3", "npm:b@4.0.0"]);
    expect(versions("yarn.lock", `"@s/a@^1.0.0":\n  version "1.2.3"\n\nb@^2, b@^2.1:\n  version "2.1.0"\n`)).toEqual(["npm:@s/a@1.2.3", "npm:b@2.1.0"]);
    expect(versions("uv.lock", `[[package]]\nname = "flask"\nversion = "3.0.0"\n`)).toEqual(["PyPI:flask@3.0.0"]);
    expect(versions("requirements-dev.txt", "Django==4.2.1 ; python_version>'3'\nuvicorn[standard]==0.3\nflask>=2\n")).toEqual(["PyPI:Django@4.2.1", "PyPI:uvicorn@0.3"]);
  });
});

describe("version ordering", () => {
  it("handles numeric parts and prereleases", () => {
    const sorted = ["15.5.9", "15.5.29", "16.0.0-beta.0", "16.0.0", "9.0.0"].sort(compareVersions);
    expect(sorted).toEqual(["9.0.0", "15.5.9", "15.5.29", "16.0.0-beta.0", "16.0.0"]);
  });
});

const pkg = { ecosystem: "npm", name: "next", version: "15.1.0", file: "package-lock.json" } as const;
const vuln = (id: string, severity: string, ...events: string[][]): OsvVuln => ({
  id,
  database_specific: { severity },
  affected: events.map(([introduced, fixed]) => ({
    package: { name: "next", ecosystem: "npm" },
    ranges: [{ type: "SEMVER", events: [{ introduced }, { fixed }] }],
  })),
});

describe("advisory summary", () => {
  it("gives one finding, worst severity, and a target on the installed release line", () => {
    const f = summarize(pkg, [
      vuln("GHSA-a", "MODERATE", ["15.0.0", "15.5.29"], ["16.0.0", "16.4.5"]),
      vuln("GHSA-b", "CRITICAL", ["15.0.0", "15.5.28"]),
    ]);
    expect(f?.severity).toBe("critical");
    expect(f?.message).toContain("2 known vulnerabilities");
    expect(f?.message).toContain("Upgrade to 15.5.29");
  });
  it("skips withdrawn advisories and escalates known malware", () => {
    expect(summarize(pkg, [{ ...vuln("GHSA-a", "HIGH"), withdrawn: "2026-01-01" }])).toBeNull();
    expect(summarize(pkg, [{ id: "MAL-2026-1" }])).toMatchObject({ ruleId: "suspicious-package", severity: "critical" });
  });
});

describe("runOnlineChecks", () => {
  const manifests = new Map([
    ["package.json", JSON.stringify({ dependencies: { "made-up-pkg": "^1.0.0", local: "workspace:*" } })],
    ["package-lock.json", JSON.stringify({ packages: { "node_modules/next": { version: "15.1.0" } } })],
  ]);

  it("reports vulnerable and nonexistent packages, sending only names and versions", async () => {
    const sent: string[] = [];
    const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
      sent.push(`${String(url)} ${String(init?.body ?? "")}`);
      if (String(url).endsWith("/querybatch")) return Response.json({ results: [{ vulns: [{ id: "GHSA-b" }] }] });
      if (String(url).includes("/vulns/")) return Response.json(vuln("GHSA-b", "CRITICAL", ["15.0.0", "15.5.28"]));
      return new Response("{}", { status: 404 });
    }) as typeof fetch;
    const r = await runOnlineChecks(manifests, fetcher);
    expect(r.warnings).toEqual([]);
    expect(r.findings.map((f) => f.ruleId).sort()).toEqual(["suspicious-package", "vulnerable-dependency"]);
    expect(sent).toHaveLength(3);
    expect(sent.join()).not.toContain("local");
  });

  it("turns a dead network into warnings, never a clean result", async () => {
    const dead = (async () => { throw new Error("offline"); }) as typeof fetch;
    const r = await runOnlineChecks(manifests, dead);
    expect(r.findings).toEqual([]);
    expect(r.warnings.join()).toContain("osv.dev lookup failed");
    expect(r.warnings.join()).toContain("npm registry lookup failed");
  });
});
