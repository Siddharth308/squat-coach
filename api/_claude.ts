/**
 * Server-only: the Claude writer and the skill files. Files starting with "_" are not routes on Vercel.
 * The API key comes from the environment (ANTHROPIC_API_KEY); it never reaches the browser.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { OUTPUT_SCHEMA, systemPrompt, userMessage } from "../src/assess/prompt.js";
import type { Writer } from "../src/assess/assess.js";
import type { ModelOutput } from "../src/assess/validate.js";
import type { RuleSet } from "../src/assess/types.js";

export const MODEL = "claude-opus-5-5";
/** USD per million tokens for claude-opus-5-5 (input, output, cache write = 1.25× input, cache read). */
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 };

/** Read from disk on every request, so an edited rules.json takes effect without a rebuild. */
export function loadSkill(root = process.cwd()): { skillMd: string; rulesJson: string; rules: RuleSet } {
  const skillMd = readFileSync(join(root, "skill", "SKILL.md"), "utf8");
  const rulesJson = readFileSync(join(root, "skill", "rules.json"), "utf8");
  return { skillMd, rulesJson, rules: JSON.parse(rulesJson) as RuleSet };
}

export function claudeWriter(skillMd: string, rulesJson: string, client = new Anthropic()): Writer {
  return async (input, rules) => {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      // Opus 5.5 defaults to medium; set explicitly. The task is careful rule application, not open-ended reasoning.
      output_config: { effort: "medium", format: { type: "json_schema", schema: OUTPUT_SCHEMA as unknown as Record<string, unknown> } },
      // On a safety decline, re-run on the default fallback model inside the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: systemPrompt(skillMd, rulesJson), cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: userMessage(input, rules.rules.map((r) => r.id)) }],
    });

    const u = response.usage;
    const usage = {
      inputTokens: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      outputTokens: u.output_tokens,
      costUsd: Number(
        ((u.input_tokens * PRICE.input + (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite + (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead + u.output_tokens * PRICE.output) / 1e6).toFixed(4),
      ),
    };
    if (response.stop_reason === "refusal") return { output: null, model: response.model, usage, note: "The model declined this request; findings were written from the measurements." };
    if (response.stop_reason === "max_tokens") return { output: null, model: response.model, usage, note: "The model's answer was cut off; findings were written from the measurements." };

    const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    try {
      return { output: JSON.parse(text) as ModelOutput, model: response.model, usage };
    } catch {
      return { output: null, model: response.model, usage, note: "The model's answer was not valid JSON; findings were written from the measurements." };
    }
  };
}
