/**
 * Baselines let an existing project gate on new problems only.
 * A fingerprint is rule + file + matched text, so moving a line does not
 * bring an accepted finding back. Counts are kept so a second copy of an
 * accepted problem still shows up as new.
 */
import { createHash } from "node:crypto";
import type { Baseline, Finding } from "./types";

export function fingerprint(f: Finding): string {
  return createHash("sha256").update(`${f.ruleId}|${f.file}|${f.snippet}`).digest("hex").slice(0, 32);
}

export function createBaseline(findings: readonly Finding[]): Baseline {
  const fingerprints: Record<string, number> = {};
  for (const f of findings) {
    const id = fingerprint(f);
    fingerprints[id] = (fingerprints[id] ?? 0) + 1;
  }
  return { version: 1, fingerprints };
}

export function parseBaseline(text: string): Baseline {
  const raw = JSON.parse(text) as { version?: unknown; fingerprints?: unknown } | null;
  if (raw?.version !== 1 || raw.fingerprints === null || typeof raw.fingerprints !== "object") {
    throw new Error("not a dcgp audit baseline file");
  }
  const entries = Object.entries(raw.fingerprints).filter(
    (e): e is [string, number] => typeof e[1] === "number",
  );
  return { version: 1, fingerprints: Object.fromEntries(entries) };
}

export function withoutBaseline(
  findings: readonly Finding[],
  baseline: Baseline,
): { fresh: Finding[]; baselined: number } {
  const left = new Map(Object.entries(baseline.fingerprints));
  const fresh = findings.filter((f) => {
    const id = fingerprint(f);
    const n = left.get(id) ?? 0;
    if (n <= 0) return true;
    left.set(id, n - 1);
    return false;
  });
  return { fresh, baselined: findings.length - fresh.length };
}
