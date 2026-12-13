/**
 * Guardrails on the model's output. The model writes the words; the numbers decide.
 *
 * 1. Unknown rules or reps are dropped; duplicates keep the first; missing (rep, rule) pairs are
 *    filled from templates. Every finding ends up with exactly one entry per rep per rule.
 * 2. The verdict must equal the deterministic one (expected.ts). If not, the verdict, explanation,
 *    uncertainty and feedback are replaced from templates, and the disagreement is logged.
 * 3. Frames, timestamps, measured values and sources always come from the code, never the model.
 * 4. Feedback must cite one of the rule's own feedback pages. Criteria that cannot be assessed
 *    from the side get no feedback.
 * 5. Numbers in the explanation or uncertainty must match a number the app measured or a
 *    threshold from the rules (±1 for rounding). Otherwise the text is replaced.
 * 6. Page references in the summary must be pages the rules cite.
 */
import { expectedFor } from "./expected.js";
import { templateExplanation, templateFinding, templateSummary, templateUncertainty } from "./templates.js";
import type { AssessInput, Finding, RepFacts, Result, Rule, RuleSet } from "./types.js";

/** What the model is asked to return (schema in prompt.ts). */
export interface ModelOutput {
  summary: string;
  findings: {
    rep: number;
    ruleId: string;
    result: Result;
    explanation: string;
    feedback: { text: string; refPage: number }[];
    uncertainty: string;
  }[];
}

/** Numbers a finding's text may mention: measured values (raw and as %), thresholds, pages, frames, times. */
function allowedNumbers(rule: Rule, rep: RepFacts): number[] {
  // 0–2 and 100 cover words like "one of two reps" or "100%"; 25 is the early-ascent quarter used for hip drive.
  const out: number[] = [0, 1, 2, 100, 25, rep.rep, rep.bottomFrame, rep.bottomSec, rep.startSec, rep.endSec, rep.knee_angle_bottom_deg];
  const vals = [
    rep.depth_margin, rep.depth_noise, rep.bar_midfoot_offset, rep.bar_horizontal_range,
    rep.back_angle_change_early_ascent, rep.back_angle_bottom_deg, rep.back_angle_early_ascent_deg,
    rep.bar_tracked_fraction, rep.earlyAscentFrame, rep.earlyAscentSec,
  ];
  for (const v of vals) {
    if (v === null) continue;
    out.push(v, Math.abs(v), Math.abs(v) * 100);
  }
  if (rule.check) out.push(rule.check.threshold, rule.check.threshold * 100);
  for (const p of [...rule.sources, ...rule.feedback]) out.push(p.refPage, p.pdfPage);
  return out;
}

const NUMBER = /\d+(?:\.\d+)?/g;

/** Returns the first number in `text` that is not close to an allowed number, or null. */
export function unsupportedNumber(text: string, allowed: number[]): string | null {
  for (const m of text.matchAll(NUMBER)) {
    const n = Number(m[0]);
    if (!allowed.some((a) => Math.abs(a - n) <= 1.01)) return m[0];
  }
  return null;
}

export function validate(output: ModelOutput | null, input: AssessInput, rules: RuleSet): { findings: Finding[]; summary: string; corrections: string[] } {
  const corrections: string[] = [];
  const ruleById = new Map(rules.rules.map((r) => [r.id, r]));
  const repByNum = new Map(input.reps.map((r) => [r.rep, r]));
  const seen = new Map<string, ModelOutput["findings"][number]>();

  for (const f of output?.findings ?? []) {
    const key = `${f.rep}:${f.ruleId}`;
    if (!ruleById.has(f.ruleId)) corrections.push(`Dropped a finding for unknown rule "${f.ruleId}".`);
    else if (!repByNum.has(f.rep)) corrections.push(`Dropped a finding for rep ${f.rep}, which does not exist.`);
    else if (seen.has(key)) corrections.push(`Dropped a duplicate finding for rep ${f.rep}, ${f.ruleId}.`);
    else seen.set(key, f);
  }

  const findings: Finding[] = [];
  for (const rep of input.reps) {
    for (const rule of rules.rules) {
      const e = expectedFor(rule, rep);
      const template = templateFinding(rule, rep, e);
      const m = seen.get(`${rep.rep}:${rule.id}`);
      if (!m) {
        if (output) corrections.push(`Rep ${rep.rep}, ${rule.id}: the model gave no finding; filled from the measurements.`);
        findings.push(output ? { ...template, validatorNote: "Written from the measurements (the model gave no finding)." } : template);
        continue;
      }
      if (m.result !== e.result) {
        corrections.push(`Rep ${rep.rep}, ${rule.id}: the model said "${m.result}" but the measurements say "${e.result}". Used the measurements.`);
        findings.push({ ...template, validatorNote: `The model said "${m.result.replaceAll("_", " ")}"; the measurements say otherwise, so this finding was written from the measurements.` });
        continue;
      }

      const finding: Finding = { ...template, explanation: m.explanation, uncertainty: m.uncertainty, feedback: [] };
      const notes: string[] = [];

      // Feedback: only the rule's own pages; none for criteria that cannot be judged from the side.
      const pages = new Map(rule.feedback.map((fb) => [fb.refPage, fb]));
      if (rule.sideView === "not_assessable") {
        if (m.feedback.length) corrections.push(`Rep ${rep.rep}, ${rule.id}: removed feedback on a criterion that cannot be assessed from the side.`);
      } else {
        for (const fb of m.feedback) {
          const src = pages.get(fb.refPage);
          if (src) finding.feedback.push({ text: fb.text, refPage: src.refPage, pdfPage: src.pdfPage });
          else corrections.push(`Rep ${rep.rep}, ${rule.id}: removed feedback citing page ${fb.refPage}, which is not one of this rule's feedback pages.`);
        }
      }

      // Numbers in the text must be ones the app measured or the rules state.
      const allowed = allowedNumbers(rule, rep);
      const badExp = unsupportedNumber(m.explanation, allowed);
      if (badExp) {
        corrections.push(`Rep ${rep.rep}, ${rule.id}: the explanation mentioned "${badExp}", which is not a measured value or rule threshold. Replaced it.`);
        finding.explanation = templateExplanation(rule, rep, e);
        notes.push("explanation rewritten from the measurements");
      }
      const badUnc = unsupportedNumber(m.uncertainty, allowed);
      if (badUnc) {
        corrections.push(`Rep ${rep.rep}, ${rule.id}: the uncertainty note mentioned "${badUnc}", which is not a measured value. Replaced it.`);
        finding.uncertainty = templateUncertainty(rule, rep, e);
        notes.push("uncertainty rewritten from the measurements");
      }
      if (notes.length) finding.validatorNote = `Validator: ${notes.join("; ")}.`;
      findings.push(finding);
    }
  }

  // Summary: any page it cites must be cited by the rules.
  let summary = output?.summary?.trim() ?? "";
  const rulePages = new Set(rules.rules.flatMap((r) => [...r.sources, ...r.feedback].flatMap((p) => [p.refPage, p.pdfPage])));
  const cited = [...summary.matchAll(/\b(?:p\.|pp\.|page|pages)\s*(\d+)/gi)].map((m) => Number(m[1]));
  const badPage = cited.find((p) => !rulePages.has(p));
  if (!summary || badPage !== undefined) {
    if (output) corrections.push(badPage !== undefined ? `The summary cited page ${badPage}, which no rule cites. Replaced it.` : "The model gave no summary; wrote one from the findings.");
    summary = templateSummary(findings, input.reps.length);
  }
  return { findings, summary, corrections };
}
