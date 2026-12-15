/** Picks the one thing to tell the lifter to fix first. */
import type { Finding } from "./types.js";

export interface MainFix {
  ruleId: string;
  /** Reps where this rule was not met, in order. */
  reps: number[];
  /** The first failing finding: its feedback and frame lead the card. */
  first: Finding;
  /** Other rules that also failed, most reps first. */
  others: string[];
}

/**
 * The rule failed on the most reps wins; ties go to the earlier rule in rules.json,
 * which lists the criteria in the order the document treats them as most important.
 * Returns null when nothing failed.
 */
export function pickMainFix(findings: Finding[], ruleOrder: string[]): MainFix | null {
  const byRule = new Map<string, Finding[]>();
  for (const f of findings) {
    if (f.result !== "does_not_meet") continue;
    byRule.set(f.ruleId, [...(byRule.get(f.ruleId) ?? []), f]);
  }
  if (byRule.size === 0) return null;
  const ranked = [...byRule.entries()].sort(
    (a, b) => b[1].length - a[1].length || ruleOrder.indexOf(a[0]) - ruleOrder.indexOf(b[0]),
  );
  const [ruleId, failing] = ranked[0];
  return { ruleId, reps: failing.map((f) => f.rep), first: failing[0], others: ranked.slice(1).map(([id]) => id) };
}
