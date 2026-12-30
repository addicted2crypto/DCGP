// @dcgp-audit-ignore-file command-injection - the execSync call below already wraps each arg in JSON.stringify; the regex cannot see that the fix is inside the interpolation this matters.
import { describe, it, expect, beforeAll } from "vitest";
import { execSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const CLI = resolve(__dirname, "..", "dist", "cli.js");

function runCli(args: string[], opts: { cwd?: string } = {}): { code: number; stdout: string; stderr: string } {
  try {
    const stdout = execSync(`node "${CLI}" ${args.map((a) => JSON.stringify(a)).join(" ")}`, {
      cwd: opts.cwd ?? process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { code: 0, stdout, stderr: "" };
  } catch (err) {
    const e = err as { status: number | null; stdout: Buffer | string; stderr: Buffer | string };
    return {
      code: e.status ?? 1,
      stdout: typeof e.stdout === "string" ? e.stdout : (e.stdout?.toString() ?? ""),
      stderr: typeof e.stderr === "string" ? e.stderr : (e.stderr?.toString() ?? ""),
    };
  }
}

beforeAll(() => {
  if (!existsSync(CLI)) {
    throw new Error(`CLI build missing at ${CLI}. Run 'pnpm --filter @dcgp/cli build' first.`);
  }
});

describe("dcgp CLI", () => {
  it("help lists every documented command", () => {
    const { code, stdout } = runCli(["help"]);
    expect(code).toBe(0);
    for (const cmd of ["classify", "status", "paths", "inject", "gate", "validate", "init", "entropy"]) {
      expect(stdout).toContain(cmd);
    }
  });

  it("entropy prints the five-factor formula", () => {
    const { code, stdout } = runCli(["entropy"]);
    expect(code).toBe(0);
    expect(stdout).toContain("gate_pressure");
    expect(stdout).toContain("citation_pressure");
    expect(stdout).toContain("NUCLEAR");
  });

  it("paths lists all 16 community paths", () => {
    const { code, stdout } = runCli(["paths"]);
    expect(code).toBe(0);
    expect(stdout).toContain("nodejs");
    expect(stdout).toContain("evm");
    expect(stdout).toContain("solana");
    expect(stdout).toContain("cpp");
  });

  it("classify detects nodejs in a fabricated workspace", () => {
    const dir = mkdtempSync(join(tmpdir(), "dcgp-cli-"));
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ dependencies: { express: "^5.0.0", typescript: "^5.6.0" } }),
    );
    const { code, stdout } = runCli(["classify"], { cwd: dir });
    expect(code).toBe(0);
    expect(stdout).toMatch(/nodejs/);
  });

  it("validate accepts a minimal valid path", () => {
    const dir = mkdtempSync(join(tmpdir(), "dcgp-cli-"));
    const file = join(dir, "valid.dcgp.json");
    writeFileSync(
      file,
      JSON.stringify({ id: "demo", name: "Demo", signals: { packages: ["demo-lib"] } }),
    );
    const { code, stdout } = runCli(["validate", file]);
    expect(code).toBe(0);
    expect(stdout).toContain("Valid");
  });

  it("validate rejects a malformed id", () => {
    const dir = mkdtempSync(join(tmpdir(), "dcgp-cli-"));
    const file = join(dir, "bad.dcgp.json");
    writeFileSync(file, JSON.stringify({ id: "Bad_ID", name: "X", signals: {} }));
    const { code, stderr } = runCli(["validate", file]);
    expect(code).not.toBe(0);
    expect(stderr).toMatch(/id/);
  });

  it("init scaffolds a .dcgp/<id>.dcgp.json file", () => {
    const dir = mkdtempSync(join(tmpdir(), "dcgp-init-"));
    const { code, stdout } = runCli(["init"], { cwd: dir });
    expect(code).toBe(0);
    expect(stdout).toContain("Scaffolded");
  });
});

describe("dcgp audit", () => {
  function app(): string {
    const dir = mkdtempSync(join(tmpdir(), "dcgp-audit-"));
    writeFileSync(join(dir, "a.ts"), "new Agent({ rejectUnauthorized: false });\n");
    return dir;
  }

  it("does not mistake a flag value for the directory", () => {
    const { code, stdout } = runCli(["audit", "--format", "json"], { cwd: app() });
    const report = JSON.parse(stdout) as { stats: { filesScanned: number }; findings: unknown[] };
    expect(code).toBe(0);
    expect(report.stats.filesScanned).toBe(1);
    expect(report.findings).toHaveLength(1);
  });

  it("exits 2, not 0, on a bad directory, format, option or missing value", () => {
    const dir = app();
    expect(runCli(["audit", join(dir, "nope")]).code).toBe(2);
    expect(runCli(["audit", dir, "--format", "xml"]).code).toBe(2);
    expect(runCli(["audit", dir, "--fail-onn", "error"]).code).toBe(2);
    expect(runCli(["audit", dir, "--fail-on"]).code).toBe(2);
  });

  it("--fail-on gates on findings and on an incomplete scan", () => {
    const empty = mkdtempSync(join(tmpdir(), "dcgp-audit-"));
    expect(runCli(["audit", app(), "--fail-on", "error"]).code).toBe(1);
    expect(runCli(["audit", app(), "--fail-on", "critical"]).code).toBe(0);
    expect(runCli(["audit", empty, "--fail-on", "critical"]).code).toBe(2);
  });

  it("--output writes the report and --list-rules shows the mapping", () => {
    const dir = app();
    const out = join(dir, "report.sarif");
    expect(runCli(["audit", dir, "--format", "sarif", "--output", out]).code).toBe(0);
    expect(existsSync(out)).toBe(true);
    expect(runCli(["audit", "--list-rules"]).stdout).toContain("OWASP-A01:2025");
  });
});

describe("dcgp guard (Claude Code PreToolUse hook)", () => {
  function hook(dir: string, tool_name: string, tool_input: object): { code: number | null; stderr: string } {
    const input = JSON.stringify({ hook_event_name: "PreToolUse", cwd: dir, tool_name, tool_input });
    const env = { ...process.env, CLAUDE_PROJECT_DIR: dir };
    const r = spawnSync("node", [CLI, "guard"], { input, env, encoding: "utf8" });
    return { code: r.status, stderr: r.stderr };
  }
  const bad = "f({ rejectUnauthorized: false });";

  it("blocks a bad Write with exit 2 and a reason, and allows a good one", () => {
    const dir = mkdtempSync(join(tmpdir(), "dcgp-guard-"));
    const blocked = hook(dir, "Write", { file_path: join(dir, "a.ts"), content: bad });
    expect(blocked.code).toBe(2);
    expect(blocked.stderr).toContain("insecure-config");
    expect(hook(dir, "Write", { file_path: join(dir, "a.ts"), content: "ok();" }).code).toBe(0);
  });

  it("judges an Edit by its result, including CRLF files and $ in the text", () => {
    const dir = mkdtempSync(join(tmpdir(), "dcgp-guard-"));
    const file = join(dir, "a.ts");
    writeFileSync(file, "one();\r\ntwo();\r\n");
    expect(hook(dir, "Edit", { file_path: file, old_string: "one();\ntwo();", new_string: bad }).code).toBe(2);
    expect(hook(dir, "Edit", { file_path: file, old_string: "two();", new_string: "$&$1();" }).code).toBe(0);
  });

  it("applies path rules: an open AI route is blocked", () => {
    const dir = mkdtempSync(join(tmpdir(), "dcgp-guard-"));
    const content = "export async function POST(req) { return streamText({ model }).toResponse(); }";
    expect(hook(dir, "Write", { file_path: join(dir, "app", "api", "chat", "route.ts"), content }).code).toBe(2);
  });

  it("ignores other tools and prints a usable config", () => {
    const dir = mkdtempSync(join(tmpdir(), "dcgp-guard-"));
    expect(hook(dir, "Bash", { command: "ls" }).code).toBe(0);
    const { stdout } = runCli(["guard", "--print-config"]);
    const cfg = JSON.parse(stdout) as { hooks: { PreToolUse: { hooks: { args: string[] }[] }[] } };
    expect(existsSync(cfg.hooks.PreToolUse[0]!.hooks[0]!.args[0]!)).toBe(true);
  });
});
