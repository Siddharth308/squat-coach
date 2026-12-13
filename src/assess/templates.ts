/**
 * Plain-English text built only from the numbers and the rules. Used when the model is not
 * available, and by the validator whenever it has to replace the model's text.
 */
import type { Expected, Finding, RepFacts, Rule } from "./types.js";

const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;
const BAR_METRICS = new Set(["bar_midfoot_offset", "bar_horizontal_range", "back_angle_change_early_ascent"]);

export function describeValue(rule: Rule, rep: RepFacts, value: number): string {
  switch (rule.check?.metric) {
    case "depth_margin":
      return Math.round(Math.abs(value) * 100) === 0
        ? `The hip centre was level with the knee centre at the bottom (tracking noise ±${pct(rep.depth_noise ?? 0)}).`
        : `The hip centre was ${pct(value)} of thigh length ${value >= 0 ? "below" : "above"} the knee centre at the bottom (tracking noise ±${pct(rep.depth_noise ?? 0)}).`;
    case "bar_midfoot_offset":
      return `At the bottom the bar was ${pct(value)} of foot length ${value >= 0 ? "in front of" : "behind"} the midfoot.`;
    case "bar_horizontal_range":
      return `The bar moved ${pct(value)} of foot length forwards and backwards during the rep.`;
    case "back_angle_change_early_ascent":
      return `The back angle went from ${rep.back_angle_bottom_deg}° at the bottom to ${rep.back_angle_early_ascent_deg}° early in the ascent (${value >= 0 ? "+" : ""}${value}°).`;
    default:
      return `Measured value: ${value}.`;
  }
}

function thresholdWords(rule: Rule): string {
  const c = rule.check;
  if (!c) return "";
  switch (c.metric) {
    case "bar_midfoot_offset":
      return `The app counts within ±${pct(c.threshold)} of foot length as over the midfoot; that tolerance is the app's assumption, not a number from the document.`;
    case "bar_horizontal_range":
      return `The app counts travel within ${pct(c.threshold)} of foot length as vertical; that tolerance is the app's assumption, not a number from the document.`;
    case "back_angle_change_early_ascent":
      return `The app treats a rise of more than ${c.threshold}° in the first quarter of the ascent as the chest lifting first; that tolerance is the app's assumption, not a number from the document.`;
    default:
      return "";
  }
}

export function templateExplanation(rule: Rule, rep: RepFacts, e: Expected): string {
  switch (e.basis) {
    case "rule_not_assessable":
      return rule.reason ?? "This criterion cannot be judged from a side-view video.";
    case "rep_problem":
      return `This rep could not be assessed: ${rep.problems.join(" ")}`;
    case "missing":
      if (rule.check && BAR_METRICS.has(rule.check.metric)) {
        return rep.barProblems.length ? `Not measured: ${rep.barProblems.join(" ")}` : "The bar position was not measured for this rep.";
      }
      return "The measurement needed for this criterion was not available for this rep.";
    case "within_tolerance":
      return e.result === "cannot_assess"
        ? `${describeValue(rule, rep, e.measuredValue!)} The difference is smaller than the tracking noise, so the app cannot tell whether this meets the criterion.`
        : `${describeValue(rule, rep, e.measuredValue!)} The difference is within the tracking noise, and the current rules count that as ${e.result === "meets" ? "meeting" : "not meeting"} the criterion.`;
    case "within_threshold":
    case "beyond_threshold":
      return `${describeValue(rule, rep, e.measuredValue!)} ${thresholdWords(rule)}`.trim();
  }
}

export function templateUncertainty(rule: Rule, rep: RepFacts, e: Expected): string {
  if (e.basis === "rule_not_assessable" || e.basis === "rep_problem" || e.basis === "missing") return "Not measured.";
  const notes: string[] = [];
  if (rule.check?.metric === "depth_margin") {
    notes.push("Estimate: the pose model gives the hip and knee joint centres, not the hip crease or the top of the kneecap.");
  } else if (rule.check && BAR_METRICS.has(rule.check.metric)) {
    notes.push("Estimate: the bar is the tracked plate centre, which sits nearer the camera than the feet.");
    if (rep.bar_tracked_fraction !== null && rep.bar_tracked_fraction < 1) notes.push(`The plate was tracked in ${pct(rep.bar_tracked_fraction)} of this rep's frames.`);
  }
  if (rule.id === "bar_over_midfoot" && e.result === "does_not_meet" && (e.measuredValue ?? 0) > 0) {
    notes.push("The load is unknown; the document notes the bar can sit slightly forward of the midfoot at light weights (p. 8).");
  }
  return notes.join(" ");
}

/** A complete finding written without the model. */
export function templateFinding(rule: Rule, rep: RepFacts, e: Expected): Finding {
  return {
    rep: rep.rep,
    ruleId: rule.id,
    criterion: rule.criterion,
    sources: rule.sources,
    result: e.result,
    frame: e.frame,
    timeSec: e.timeSec,
    measuredValue: e.measuredValue,
    measurementName: rule.check?.metric ?? null,
    explanation: templateExplanation(rule, rep, e),
    feedback: e.result === "does_not_meet" ? rule.feedback : [],
    uncertainty: templateUncertainty(rule, rep, e),
  };
}

export function templateSummary(findings: Finding[], repCount: number): string {
  if (repCount === 0) return "No reps were found, so nothing could be assessed.";
  const failing = findings.filter((f) => f.result === "does_not_meet");
  const meets = new Set(findings.filter((f) => f.result === "meets").map((f) => f.ruleId));
  const parts = [`${repCount} rep${repCount === 1 ? " was" : "s were"} analysed.`];
  if (meets.size) parts.push(`Met: ${[...meets].join(", ").replaceAll("_", " ")}.`);
  const cue = failing.find((f) => f.feedback.length)?.feedback[0];
  if (cue) parts.push(`Most important to fix: ${cue.text.replace(/\.$/, "")} (p. ${cue.refPage}).`);
  parts.push("Stance, knees, eye gaze, bar placement and grip need a front or close-up view, so they were not assessed.");
  return parts.join(" ");
}
