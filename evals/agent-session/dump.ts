/** Writes the exact user message the live writer would send, per case, so an agent can run the skill by hand. */
import { readFileSync, writeFileSync } from "node:fs";
import { CASES } from "../cases.js";
import { userMessage } from "../../src/assess/prompt.js";
import { toFacts } from "../../src/analysis/toFacts.js";
import type { AssessInput, RuleSet } from "../../src/assess/types.js";

const rules = JSON.parse(readFileSync("skill/rules.json", "utf8")) as RuleSet;
const all: { id: string; input: AssessInput; rules: RuleSet }[] = CASES.map((c, i) => ({
  id: `case${i + 1}`, input: c.input, rules: c.editRules ? c.editRules(rules) : rules,
}));
for (const name of ["common", "oblique"]) {
  all.push({ id: name, input: toFacts(JSON.parse(readFileSync(`docs/evidence/${name}-measurements.json`, "utf8"))), rules });
}
for (const a of all) {
  const edited = JSON.stringify(a.rules) !== JSON.stringify(rules);
  const note = edited ? "\n\n## Rule edit for this run\nThe depth rule's check is replaced by:\n" + JSON.stringify(a.rules.rules.find((r) => r.id === "depth")!.check) : "";
  writeFileSync(`evals/agent-session/inputs/${a.id}.md`, userMessage(a.input, a.rules.rules.map((r) => r.id)) + note + "\n");
}
console.log(all.map((a) => a.id).join(" "));
