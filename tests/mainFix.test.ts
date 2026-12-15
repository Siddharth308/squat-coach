import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { assess } from "../src/assess/assess";
import { pickMainFix } from "../src/assess/mainFix";
import type { RuleSet } from "../src/assess/types";
import { toFacts } from "../src/analysis/toFacts";
import type { Measurements } from "../src/analysis/measure";
import { CASES } from "../evals/cases";

const rules = JSON.parse(readFileSync("skill/rules.json", "utf8")) as RuleSet;
const order = rules.rules.map((r) => r.id);

test("common sample: bar over mid-foot leads (fails on both reps, ties with bar path, earlier in the rules)", async () => {
  const m = JSON.parse(readFileSync("docs/evidence/common-measurements.json", "utf8")) as Measurements;
  const a = await assess(toFacts(m), rules, null);
  const fix = pickMainFix(a.findings, order)!;
  expect(fix.ruleId).toBe("bar_over_midfoot");
  expect(fix.reps).toEqual([1, 2]);
  expect(fix.others).toEqual(["bar_path_vertical"]);
  expect(fix.first.feedback[0].refPage).toBe(32);
});

test("nothing failed: no main fix", async () => {
  const clean = CASES[0];
  const a = await assess(clean.input, rules, null);
  expect(pickMainFix(a.findings, order)).toBeNull();
});

test("chest-first case: hip drive is the main fix", async () => {
  const a = await assess(CASES[5].input, rules, null);
  expect(pickMainFix(a.findings, order)?.ruleId).toBe("hip_drive");
});
