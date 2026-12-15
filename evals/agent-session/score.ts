/** Scores the session-agent findings exactly like the live eval: raw agreement before the validator, corrections after. */
import { readFileSync, writeFileSync } from "node:fs";
import { CASES } from "../cases.js";
import { toFacts } from "../../src/analysis/toFacts.js";
import { expectedAll } from "../../src/assess/expected.js";
import { validate, type ModelOutput } from "../../src/assess/validate.js";
import type { AssessInput, RuleSet } from "../../src/assess/types.js";

const rules = JSON.parse(readFileSync("skill/rules.json", "utf8")) as RuleSet;
const out = JSON.parse(readFileSync("evals/agent-session/outputs/agent-outputs.json", "utf8"));
const runs: { id: string; name: string; input: AssessInput; rules: RuleSet; expect?: Record<string, string> }[] = CASES.map((c, i) => ({
  id: `case${i + 1}`, name: c.name, input: c.input, rules: c.editRules ? c.editRules(rules) : rules, expect: c.expect,
}));
for (const n of ["common", "oblique"]) runs.push({ id: n, name: `real video: ${n}`, input: toFacts(JSON.parse(readFileSync(`docs/evidence/${n}-measurements.json`, "utf8"))), rules });

const rows = [];
let agree = 0, total = 0, corr = 0, failsExpect = 0;
for (const r of runs) {
  const o = out[r.id] as ModelOutput;
  // SKILL.md step 1: not_assessable rules take the rule's own reason, no feedback.
  for (const rep of r.input.reps) for (const rule of r.rules.rules) if (rule.sideView === "not_assessable")
    o.findings.push({ rep: rep.rep, ruleId: rule.id, result: "cannot_assess", explanation: rule.reason ?? "", feedback: [], uncertainty: "" });
  const exp = expectedAll(r.input, r.rules);
  const raw = exp.filter((e) => o.findings.find((f) => f.rep === e.rep && f.ruleId === e.ruleId)?.result === e.result).length;
  const v = validate(o, r.input, r.rules);
  const after = Object.fromEntries(v.findings.map((f) => [`${f.rep}:${f.ruleId}`, f.result]));
  const misses = Object.entries(r.expect ?? {}).filter(([k, want]) => after[k] !== want);
  agree += raw; total += exp.length; corr += v.corrections.length; failsExpect += misses.length;
  rows.push({ case: r.name, rawAgreement: `${raw}/${exp.length}`, corrections: v.corrections, expectMisses: misses, summary: v.summary, findings: v.findings });
}
writeFileSync("evals/results/agent-session-2026-12-15.json", JSON.stringify({ writer: "Claude Opus 5.5 in a Claude Code session, following SKILL.md by hand (no API call)", rows }, null, 2));
console.table(rows.map((r) => ({ case: r.case.slice(0, 60), raw: r.rawAgreement, corrections: r.corrections.length })));
console.log(`raw agreement ${agree}/${total}; validator corrections ${corr}; expected-check misses ${failsExpect}`);
for (const r of rows) for (const c of r.corrections) console.log(`- [${r.case.slice(0, 30)}] ${c}`);
