/**
 * Deterministic verdicts: the rule's `check` applied to the rep's numbers.
 * The model never has the final word on a verdict; this does (see validate.ts).
 */
import type { AssessInput, Expected, RepFacts, Rule, RuleSet } from "./types.js";

/** Frame and time a rule's evidence refers to. */
export function evidenceFrame(rule: Rule, rep: RepFacts): { frame: number; timeSec: number } {
  if (rule.check?.metric === "back_angle_change_early_ascent" && rep.earlyAscentFrame !== null && rep.earlyAscentSec !== null) {
    return { frame: rep.earlyAscentFrame, timeSec: rep.earlyAscentSec };
  }
  return { frame: rep.bottomFrame, timeSec: rep.bottomSec };
}

export function expectedFor(rule: Rule, rep: RepFacts): Expected {
  const base = { rep: rep.rep, ruleId: rule.id, ...evidenceFrame(rule, rep) };
  if (rule.sideView === "not_assessable" || !rule.check) {
    return { ...base, result: "cannot_assess", measuredValue: null, basis: "rule_not_assessable" };
  }
  const { check } = rule;
  const value = rep[check.metric];
  if (rep.problems.length > 0) return { ...base, result: "cannot_assess", measuredValue: value, basis: "rep_problem" };
  if (value === null || !Number.isFinite(value)) return { ...base, result: "cannot_assess", measuredValue: null, basis: "missing" };

  switch (check.kind) {
    case "at_least": {
      const tol = typeof check.tolerance === "number" ? check.tolerance : check.tolerance ? rep[check.tolerance] : 0;
      if (tol === null) return { ...base, result: "cannot_assess", measuredValue: value, basis: "missing" };
      if (value > check.threshold + tol) return { ...base, result: "meets", measuredValue: value, basis: "within_threshold" };
      if (value < check.threshold - tol) return { ...base, result: "does_not_meet", measuredValue: value, basis: "beyond_threshold" };
      return { ...base, result: check.withinTolerance ?? "cannot_assess", measuredValue: value, basis: "within_tolerance" };
    }
    case "at_most":
      return value <= check.threshold
        ? { ...base, result: "meets", measuredValue: value, basis: "within_threshold" }
        : { ...base, result: "does_not_meet", measuredValue: value, basis: "beyond_threshold" };
    case "abs_at_most":
      return Math.abs(value) <= check.threshold
        ? { ...base, result: "meets", measuredValue: value, basis: "within_threshold" }
        : { ...base, result: "does_not_meet", measuredValue: value, basis: "beyond_threshold" };
  }
}

/** One expected verdict per rep per rule, in rep order then rule order. */
export function expectedAll(input: AssessInput, rules: RuleSet): Expected[] {
  return input.reps.flatMap((rep) => rules.rules.map((rule) => expectedFor(rule, rep)));
}
