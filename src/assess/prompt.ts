/** The request the assessor sends to Claude: system = the skill, user = the measured facts. */
import type { AssessInput } from "./types.js";

/** JSON schema for the model's answer (structured outputs: no numeric/length constraints, all objects closed). */
export const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["findings", "summary"],
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["rep", "ruleId", "result", "explanation", "feedback", "uncertainty"],
        properties: {
          rep: { type: "integer" },
          ruleId: { type: "string" },
          result: { type: "string", enum: ["meets", "does_not_meet", "cannot_assess"] },
          explanation: { type: "string", description: "One or two sentences for the lifter: what was measured and why this result." },
          feedback: {
            type: "array",
            description: "Coaching taken only from this rule's feedback entries, each with its refPage. Empty if none applies.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["text", "refPage"],
              properties: { text: { type: "string" }, refPage: { type: "integer" } },
            },
          },
          uncertainty: { type: "string", description: "What limits confidence in this finding, in one sentence. Empty string if nothing to add." },
        },
      },
    },
    summary: { type: "string", description: "Two or three plain-English sentences for the lifter." },
  },
} as const;

/**
 * System prompt: the skill instructions and the rules, verbatim. Kept byte-stable across requests
 * so it can be cached; everything that varies goes in the user message.
 */
export function systemPrompt(skillMd: string, rulesJson: string): string {
  return `${skillMd.trim()}\n\n## rules.json\n\n\`\`\`json\n${rulesJson.trim()}\n\`\`\`\n`;
}

export function userMessage(input: AssessInput, ruleIds: string[]): string {
  return [
    `Assess every rep against every rule. There are ${input.reps.length} reps and ${ruleIds.length} rules (${ruleIds.join(", ")}), so return exactly ${input.reps.length * ruleIds.length} findings.`,
    "Each rule's `check` field states exactly how its number decides the result; apply it as written.",
    "If a rep has `problems`, every rule for that rep is cannot_assess. If a rule's metric is null, the result is cannot_assess; use `barProblems` to say why when the bar is involved.",
    "Quote numbers only from the measurements or the rules. Units: depth_margin and depth_noise are fractions of thigh length; bar_midfoot_offset and bar_horizontal_range are fractions of foot length (say them as percentages); angles are degrees.",
    "",
    "## measurements",
    "```json",
    JSON.stringify(input, null, 2),
    "```",
  ].join("\n");
}
