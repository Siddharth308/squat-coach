/**
 * The whole assessment: ask the writer for findings, then validate them against the numbers.
 * The writer is injected so tests and evals can run without the network.
 */
import { validate, type ModelOutput } from "./validate.js";
import type { Assessment, AssessInput, RuleSet } from "./types.js";

export interface WriterResult {
  output: ModelOutput | null;
  model?: string;
  usage?: Assessment["usage"];
  /** Why the model's text was not used (no key, refusal, error). */
  note?: string;
}

export type Writer = (input: AssessInput, rules: RuleSet) => Promise<WriterResult>;

export async function assess(input: AssessInput, rules: RuleSet, writer: Writer | null): Promise<Assessment> {
  let w: WriterResult = { output: null, note: "No model configured; findings were written from the measurements." };
  if (writer && input.reps.length > 0) {
    try {
      w = await writer(input, rules);
    } catch (err) {
      w = { output: null, note: `The model call failed (${err instanceof Error ? err.message : String(err)}); findings were written from the measurements.` };
    }
  }
  const v = validate(w.output, input, rules);
  return {
    skillVersion: rules.skillVersion,
    writer: w.output ? "claude" : "rules-only",
    model: w.model,
    summary: v.summary,
    findings: v.findings,
    corrections: w.note ? [w.note, ...v.corrections] : v.corrections,
    usage: w.usage,
  };
}
