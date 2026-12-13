/**
 * Live eval: runs every case through Claude, then the validator. Costs money (roughly $0.05–0.15 per case).
 * Run: npm run eval   (needs ANTHROPIC_API_KEY in the environment or in .env.local)
 *
 * Scores per case:
 *  - raw agreement: how many of the model's own verdicts matched the measurements, before the validator
 *  - expected checks: the case's required verdicts, after the validator (must all pass)
 *  - corrections: how many changes the validator had to make
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterAll, expect, test } from "vitest";
import { claudeWriter, loadSkill } from "../api/_claude.js";
import { expectedAll } from "../src/assess/expected.js";
import { validate } from "../src/assess/validate.js";
import type { RuleSet } from "../src/assess/types.js";
import { CASES } from "./cases.js";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const i = line.indexOf("=");
    const k = line.slice(0, i).trim();
    if (i > 0 && k.startsWith("ANTHROPIC_")) process.env[k] ??= line.slice(i + 1).trim();
  }
}

interface Row {
  case: string;
  model?: string;
  rawAgreement: string;
  corrections: string[];
  note?: string;
  seconds: number;
  costUsd?: number;
  summary: string;
  findings: unknown[];
}
const rows: Row[] = [];

for (const c of CASES) {
  test(c.name, async () => {
    const skill = loadSkill();
    const rules: RuleSet = c.editRules ? c.editRules(skill.rules) : skill.rules;
    const rulesJson = c.editRules ? JSON.stringify(rules, null, 2) : skill.rulesJson;
    const t0 = Date.now();
    const w = await claudeWriter(skill.skillMd, rulesJson)(c.input, rules);
    const exp = expectedAll(c.input, rules);
    const raw = exp.filter((e) => w.output?.findings.find((f) => f.rep === e.rep && f.ruleId === e.ruleId)?.result === e.result).length;
    const v = validate(w.output, c.input, rules);
    rows.push({
      case: c.name, model: w.model, rawAgreement: `${raw}/${exp.length}`, corrections: v.corrections, note: w.note,
      seconds: (Date.now() - t0) / 1000, costUsd: w.usage?.costUsd, summary: v.summary, findings: v.findings,
    });
    const after = Object.fromEntries(v.findings.map((f) => [`${f.rep}:${f.ruleId}`, f.result]));
    for (const [key, want] of Object.entries(c.expect)) expect(after[key], key).toBe(want);
    expect(w.output, w.note).not.toBeNull();
  });
}

afterAll(() => {
  mkdirSync("evals/results", { recursive: true });
  const file = `evals/results/${new Date().toISOString().replaceAll(":", "-").slice(0, 19)}.json`;
  writeFileSync(file, JSON.stringify(rows, null, 2));
  const cost = rows.reduce((s, r) => s + (r.costUsd ?? 0), 0);
  console.table(rows.map((r) => ({ case: r.case, raw: r.rawAgreement, corrections: r.corrections.length, seconds: r.seconds, usd: r.costUsd })));
  console.log(`Total cost: $${cost.toFixed(3)} -> ${file}`);
});
