import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { assess } from "../src/assess/assess";
import { expectedAll } from "../src/assess/expected";
import { validate, type ModelOutput } from "../src/assess/validate";
import type { RuleSet } from "../src/assess/types";
import { toFacts } from "../src/analysis/toFacts";
import type { Measurements } from "../src/analysis/measure";
import { CASES, single } from "../evals/cases";

const RULES = JSON.parse(readFileSync("skill/rules.json", "utf8")) as RuleSet;
const verdicts = (rules: RuleSet, c: (typeof CASES)[number]) =>
  Object.fromEntries(expectedAll(c.input, rules).map((e) => [`${e.rep}:${e.ruleId}`, e.result]));

describe("deterministic verdicts (the eval cases)", () => {
  for (const c of CASES) {
    test(c.name, () => {
      const got = verdicts(c.editRules ? c.editRules(RULES) : RULES, c);
      for (const [key, want] of Object.entries(c.expect)) expect(got[key], key).toBe(want);
    });
  }

  test("every rule has sources with both page numbers, and pdfPage = refPage + 3", () => {
    for (const r of RULES.rules) {
      for (const p of [...r.sources, ...r.feedback]) expect(p.pdfPage - p.refPage, r.id).toBe(3);
      expect(r.sources.length, r.id).toBeGreaterThan(0);
      if (r.sideView !== "not_assessable") expect(r.check, r.id).toBeDefined();
    }
  });
});

describe("real runs", () => {
  test("common sample: depth within noise, bar forward of midfoot (app tolerance), hip drive meets", () => {
    const m = JSON.parse(readFileSync("docs/evidence/common-measurements.json", "utf8")) as Measurements;
    const got = Object.fromEntries(expectedAll(toFacts(m), RULES).map((e) => [`${e.rep}:${e.ruleId}`, e.result]));
    expect(got["1:depth"]).toBe("cannot_assess");
    expect(got["2:depth"]).toBe("cannot_assess");
    expect(got["1:bar_over_midfoot"]).toBe("does_not_meet");
    expect(got["1:hip_drive"]).toBe("meets");
    expect(got["1:stance"]).toBe("cannot_assess");
  });

  test("oblique video: every rep is flagged, so every verdict is cannot_assess", () => {
    const m = JSON.parse(readFileSync("docs/evidence/oblique-measurements.json", "utf8")) as Measurements;
    expect(expectedAll(toFacts(m), RULES).every((e) => e.result === "cannot_assess")).toBe(true);
  });
});

describe("validator", () => {
  const input = single({ depth_margin: -0.2 }); // shallow: depth does_not_meet
  const good = (): ModelOutput => ({
    summary: "One rep was analysed. Depth was short of parallel; see p. 33.",
    findings: RULES.rules.map((r) => ({
      rep: 1,
      ruleId: r.id,
      result: expectedAll(input, RULES).find((e) => e.ruleId === r.id)!.result,
      explanation: r.id === "depth" ? "The hip centre was 20% of thigh length above the knee centre." : "Fine.",
      feedback: r.id === "depth" ? [{ text: "Commit to full depth.", refPage: 33 }] : [],
      uncertainty: "",
    })),
  });

  test("a correct answer passes untouched", () => {
    const v = validate(good(), input, RULES);
    expect(v.corrections).toEqual([]);
    expect(v.findings).toHaveLength(RULES.rules.length);
    expect(v.findings.find((f) => f.ruleId === "depth")!.feedback[0].pdfPage).toBe(36);
  });

  test("a wrong verdict is overridden by the measurements and logged", () => {
    const o = good();
    o.findings.find((f) => f.ruleId === "depth")!.result = "meets";
    const v = validate(o, input, RULES);
    expect(v.findings.find((f) => f.ruleId === "depth")!.result).toBe("does_not_meet");
    expect(v.corrections.join()).toMatch(/model said "meets"/);
  });

  test("feedback citing a page the rule does not cite is removed", () => {
    const o = good();
    o.findings.find((f) => f.ruleId === "depth")!.feedback.push({ text: "Squat to a box.", refPage: 12 });
    const v = validate(o, input, RULES);
    expect(v.findings.find((f) => f.ruleId === "depth")!.feedback.map((f) => f.refPage)).toEqual([33]);
    expect(v.corrections.join()).toMatch(/page 12/);
  });

  test("an invented number in the explanation is replaced", () => {
    const o = good();
    o.findings.find((f) => f.ruleId === "depth")!.explanation = "Your hips stopped 7 cm above parallel.";
    const v = validate(o, input, RULES);
    expect(v.findings.find((f) => f.ruleId === "depth")!.explanation).toMatch(/20% of thigh length above/);
    expect(v.corrections.join()).toMatch(/"7"/);
  });

  test("unknown rules, unknown reps and duplicates are dropped; missing findings are filled", () => {
    const o = good();
    o.findings = o.findings.filter((f) => f.ruleId !== "grip");
    o.findings.push({ ...o.findings[0], ruleId: "elbow_flare" }, { ...o.findings[0], rep: 9 }, { ...o.findings[0] });
    const v = validate(o, input, RULES);
    expect(v.findings).toHaveLength(RULES.rules.length);
    expect(v.corrections.join("\n")).toMatch(/unknown rule "elbow_flare"[\s\S]*rep 9[\s\S]*duplicate[\s\S]*grip: the model gave no finding/);
  });

  test("feedback on a criterion that needs another camera angle is removed", () => {
    const o = good();
    o.findings.find((f) => f.ruleId === "stance")!.feedback = [{ text: "Heels at shoulder width.", refPage: 19 }];
    const v = validate(o, input, RULES);
    expect(v.findings.find((f) => f.ruleId === "stance")!.feedback).toEqual([]);
  });

  test("a summary citing a page no rule cites is replaced", () => {
    const o = good();
    o.summary = "Great squat. See page 99.";
    const v = validate(o, input, RULES);
    expect(v.summary).not.toMatch(/99/);
  });

  test("without a model, findings are written from the measurements", async () => {
    const a = await assess(input, RULES, null);
    expect(a.writer).toBe("rules-only");
    expect(a.findings.find((f) => f.ruleId === "depth")!.feedback.length).toBeGreaterThan(0);
    expect(a.summary).toMatch(/1 rep was analysed/);
  });

  test("a failing model call falls back to the measurements", async () => {
    const a = await assess(input, RULES, async () => {
      throw new Error("network down");
    });
    expect(a.writer).toBe("rules-only");
    expect(a.corrections[0]).toMatch(/network down/);
  });
});
