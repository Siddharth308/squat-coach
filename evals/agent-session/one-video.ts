/** One real Claude call on a recorded video's measurements, to measure the per-video cost. */
import { readFileSync, existsSync } from "node:fs";
import { claudeWriter, loadSkill } from "../../api/_claude.js";
import { toFacts } from "../../src/analysis/toFacts.js";
import { validate } from "../../src/assess/validate.js";
if (existsSync(".env.local")) for (const l of readFileSync(".env.local", "utf8").split("\n")) { const i = l.indexOf("="); const k = l.slice(0, i).trim(); if (i > 0 && k.startsWith("ANTHROPIC_")) process.env[k] ??= l.slice(i + 1).trim(); }
const name = process.argv[2] ?? "common";
const input = toFacts(JSON.parse(readFileSync(`docs/evidence/${name}-measurements.json`, "utf8")));
const skill = loadSkill();
const w = await claudeWriter(skill.skillMd, skill.rulesJson)(input, skill.rules);
const v = validate(w.output, input, skill.rules);
console.log(JSON.stringify({ video: name, reps: input.reps.length, model: w.model, usage: w.usage, corrections: v.corrections, note: w.note, summary: v.summary }, null, 2));
