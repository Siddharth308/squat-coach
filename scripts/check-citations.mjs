// Checks every quote in skill/rules.json against the reference PDF's page text.
// macOS: osascript -l JavaScript scripts/pdf-pages.jxa.js <pdf> > pages.json && node scripts/check-citations.mjs pages.json
import { readFileSync } from "node:fs";
const pages = JSON.parse(readFileSync(process.argv[2], "utf8"));
const rules = JSON.parse(readFileSync("skill/rules.json", "utf8"));
const norm = (s) => s.toLowerCase().replace(/[‘’“”"]/g, "").replace(/[–—-]/g, "-").replace(/\s+/g, " ");
let bad = 0;
console.log("| Rule | Quote (start) | Cited ref p. (PDF p.) | Found on PDF p. | Result |\n|---|---|---|---|---|");
for (const r of rules.rules) for (const s of r.sources) {
  const found = Object.entries(pages).filter(([, t]) => norm(t).includes(norm(s.quote))).map(([k]) => +k);
  const ok = found.includes(s.pdfPage) && s.pdfPage === s.refPage + 3;
  if (!ok) bad++;
  console.log(`| ${r.id} | "${s.quote.slice(0, 50)}…" | ${s.refPage} (${s.pdfPage}) | ${found.join(", ") || "none"} | ${ok ? "OK" : "CHECK"} |`);
}
console.log(`\n${bad === 0 ? "All quotes found on their cited page." : bad + " quote(s) need checking."}`);
