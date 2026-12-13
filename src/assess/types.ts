/**
 * Shared types for the assessment step. Pure (no DOM, no Node), so the browser, the serverless
 * function and the evals all use the same code.
 */

export type Result = "meets" | "does_not_meet" | "cannot_assess";

/** One page reference into the source document. */
export interface PageRef {
  refPage: number;
  pdfPage: number;
}

export interface RuleSource extends PageRef {
  section: string;
  quote: string;
}

export interface RuleFeedback extends PageRef {
  text: string;
}

/** Machine-readable form of a rule's threshold (see `checkSemantics` in rules.json). */
export interface RuleCheck {
  metric: keyof MetricValues;
  kind: "at_least" | "at_most" | "abs_at_most";
  threshold: number;
  /** A number, or the name of a per-rep noise metric. Only used by `at_least`. */
  tolerance?: number | keyof MetricValues;
  /** Result when the value is inside the tolerance band (`at_least` only). */
  withinTolerance?: Result;
}

export interface Rule {
  id: string;
  criterion: string;
  sources: RuleSource[];
  sideView: "assessable" | "estimate" | "not_assessable";
  measurement?: string;
  documentThreshold?: string;
  appAssumptions?: string[];
  reason?: string;
  feedback: RuleFeedback[];
  check?: RuleCheck;
  verifiedBy: string | null;
}

export interface RuleSet {
  skillVersion: string;
  rules: Rule[];
}

/** Numbers the rules are checked against. null = not measured. */
export interface MetricValues {
  /** (hip − knee) / thigh length at the bottom; positive = hip below knee. */
  depth_margin: number | null;
  /** 2σ landmark noise for depth_margin, thigh lengths. */
  depth_noise: number | null;
  /** (bar − midfoot) / foot length at the bottom; positive = towards the toes. */
  bar_midfoot_offset: number | null;
  /** Bar's horizontal travel during the rep / foot length. */
  bar_horizontal_range: number | null;
  /** Back angle change bottom → early ascent, degrees; positive = more upright. */
  back_angle_change_early_ascent: number | null;
}

/** Everything the assessor knows about one rep. This is what the model sees. */
export interface RepFacts extends MetricValues {
  rep: number;
  startSec: number;
  endSec: number;
  bottomFrame: number;
  bottomSec: number;
  /** Frame/time of the early-ascent sample used for hip drive. */
  earlyAscentFrame: number | null;
  earlyAscentSec: number | null;
  back_angle_bottom_deg: number | null;
  back_angle_early_ascent_deg: number | null;
  knee_angle_bottom_deg: number;
  bar_marked: boolean;
  bar_tracked_fraction: number | null;
  /** Why the whole rep cannot be assessed (e.g. not side-on). */
  problems: string[];
  /** Why the bar-based values are missing. */
  barProblems: string[];
}

export interface AssessInput {
  fps: number;
  durationSec: number;
  /** Video-level warnings, e.g. parts of the video that could not be used. */
  videoProblems: string[];
  reps: RepFacts[];
}

/** The deterministic verdict for one (rep, rule), computed from the numbers and the rule's check. */
export interface Expected {
  rep: number;
  ruleId: string;
  result: Result;
  /** The value compared, or null. */
  measuredValue: number | null;
  /** Short machine reason, e.g. "within_noise", "rule_not_assessable", "rep_problem", "missing". */
  basis: "rule_not_assessable" | "rep_problem" | "missing" | "within_tolerance" | "beyond_threshold" | "within_threshold";
  frame: number;
  timeSec: number;
}

export interface Finding {
  rep: number;
  ruleId: string;
  criterion: string;
  sources: RuleSource[];
  result: Result;
  frame: number;
  timeSec: number;
  measuredValue: number | null;
  measurementName: string | null;
  explanation: string;
  feedback: RuleFeedback[];
  uncertainty: string;
  /** Set when the validator changed or filled this finding. */
  validatorNote?: string;
}

export interface Assessment {
  skillVersion: string;
  /** "claude" when the model wrote the text; "rules-only" when it did not (no key, error, refusal). */
  writer: "claude" | "rules-only";
  model?: string;
  summary: string;
  findings: Finding[];
  /** Validator log: every change it made to the model output. */
  corrections: string[];
  usage?: { inputTokens: number; outputTokens: number; costUsd: number };
}
