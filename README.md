# Squat Check

Upload a side-view video of barbell back squats and get per-rep feedback against a reference coaching document, with the evidence for every finding: the frame, the measurement, the rule and its source page. When the video can't support a judgement, the app says **cannot assess** instead of guessing.

## How it works

```
video (stays in the browser)
  → MediaPipe Pose, 15 fps, frame by frame          src/pose/
  → plate tracking (user marks the plate once)       src/analysis/barTracker.ts
  → measurements: reps, depth vs noise, bar over     src/analysis/measure.ts
    midfoot, bar drift, back angle, side-view check
  → per-rep facts (numbers only) → POST /api/assess  src/analysis/toFacts.ts, api/assess.ts
  → verdicts computed from rules.json `check`        src/assess/expected.ts
  → Claude writes explanations + feedback            api/_claude.ts (skill = system prompt)
  → validator: verdicts, numbers, pages must match   src/assess/validate.ts
  → results: overlay on the original video + cards   src/components/
```

- **The skill** is in [`skill/`](skill): `SKILL.md` (how to assess) and `rules.json` (9 criteria, each with quoted sources, page numbers, whether a side view can judge it, the document's threshold, the app's own assumptions kept separate, and feedback with pages).
- **The numbers decide; the model writes.** Claude never sees the video and cannot change a verdict: the validator replaces any verdict, number or page that disagrees with the measurements and the rules, and logs it.
- **Without an API key** (or if the call fails) the app still works and writes plain findings from the measurements, labelled as such.

## Run locally

```bash
npm install
echo "ANTHROPIC_API_KEY=..." > .env.local   # optional; without it findings are written from the measurements
npm run dev
```

```bash
npm test        # unit tests + offline evals (no API calls)
npm run eval    # live evals against Claude (costs money; needs ANTHROPIC_API_KEY)
```

## Change a rule

Edit `skill/rules.json` (for example the depth rule's `check.withinTolerance`) and run the same video again: the server reads the rules on every request.

## More

- `docs/BUILD_LOG.md`: what was built, what was checked, and the mistakes caught along the way.
- `docs/evidence/`: annotated frames and measurements from the test videos (sources credited there).
