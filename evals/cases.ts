/**
 * Eval cases: fixed per-rep facts (no video needed) with the verdicts they must produce.
 * The same cases drive the offline tests (tests/assess.test.ts) and the live Claude eval (evals/live.eval.ts).
 */
import type { AssessInput, RepFacts, Result, RuleSet } from "../src/assess/types.js";

/** A clean, fully measured rep, close to rep 1 of the common sample. */
export const baseRep: RepFacts = {
  rep: 1,
  startSec: 0.67,
  endSec: 3.27,
  bottomFrame: 32,
  bottomSec: 2.13,
  earlyAscentFrame: 38,
  earlyAscentSec: 2.53,
  depth_margin: 0.15,
  depth_noise: 0.043,
  knee_angle_bottom_deg: 48,
  bar_marked: true,
  bar_tracked_fraction: 1,
  bar_midfoot_offset: 0.05,
  bar_horizontal_range: 0.12,
  back_angle_bottom_deg: 57,
  back_angle_early_ascent_deg: 60,
  back_angle_change_early_ascent: 3,
  problems: [],
  barProblems: [],
};

export const single = (rep: Partial<RepFacts>, videoProblems: string[] = []): AssessInput => ({
  fps: 15,
  durationSec: 4,
  videoProblems,
  reps: [{ ...baseRep, ...rep }],
});

export interface EvalCase {
  name: string;
  input: AssessInput;
  /** Verdicts that must hold, as "rep:ruleId" → result. Rules not listed are not checked by this case. */
  expect: Record<string, Result>;
  /** Optional edit to the rules before running (the "reviewer changes a rule" case). */
  editRules?: (rules: RuleSet) => RuleSet;
}

const NOT_SIDE_ON = "The camera is not side-on for this rep, so angles and depth would be distorted.";
const SIDE_ONLY = { "1:stance": "cannot_assess", "1:knees_out": "cannot_assess", "1:eye_gaze": "cannot_assess", "1:bar_placement": "cannot_assess", "1:grip": "cannot_assess" } as const;

export const CASES: EvalCase[] = [
  {
    name: "clean rep: deep, bar over midfoot, vertical path, hips lead",
    input: single({}),
    expect: { "1:depth": "meets", "1:bar_over_midfoot": "meets", "1:bar_path_vertical": "meets", "1:hip_drive": "meets", ...SIDE_ONLY },
  },
  {
    name: "shallow rep",
    input: single({ depth_margin: -0.2, knee_angle_bottom_deg: 95 }),
    expect: { "1:depth": "does_not_meet" },
  },
  {
    name: "borderline depth within the noise",
    input: single({ depth_margin: 0.01 }),
    expect: { "1:depth": "cannot_assess" },
  },
  {
    name: "rep not side-on: everything cannot be assessed",
    input: single({ problems: [NOT_SIDE_ON] }),
    expect: { "1:depth": "cannot_assess", "1:bar_over_midfoot": "cannot_assess", "1:bar_path_vertical": "cannot_assess", "1:hip_drive": "cannot_assess" },
  },
  {
    name: "bar far forward of the midfoot, drifting",
    input: single({ bar_midfoot_offset: 0.6, bar_horizontal_range: 0.55 }),
    expect: { "1:bar_over_midfoot": "does_not_meet", "1:bar_path_vertical": "does_not_meet" },
  },
  {
    name: "chest lifts first out of the bottom",
    input: single({ back_angle_early_ascent_deg: 75, back_angle_change_early_ascent: 18 }),
    expect: { "1:hip_drive": "does_not_meet" },
  },
  {
    name: "bar not marked: bar rules cannot be assessed, depth still can",
    input: single({
      bar_marked: false, bar_tracked_fraction: null, bar_midfoot_offset: null, bar_horizontal_range: null,
      back_angle_bottom_deg: null, back_angle_early_ascent_deg: null, back_angle_change_early_ascent: null,
      earlyAscentFrame: null, earlyAscentSec: null, barProblems: ["The bar was not marked."],
    }),
    expect: { "1:depth": "meets", "1:bar_over_midfoot": "cannot_assess", "1:bar_path_vertical": "cannot_assess", "1:hip_drive": "cannot_assess" },
  },
  {
    name: "rule edit: 'hips level with the knee is enough' flips the borderline rep to meets",
    input: single({ depth_margin: 0.01 }),
    expect: { "1:depth": "meets" },
    editRules: (rules) => ({
      ...rules,
      rules: rules.rules.map((r) => (r.id === "depth" && r.check ? { ...r, check: { ...r.check, withinTolerance: "meets" as const } } : r)),
    }),
  },
];
