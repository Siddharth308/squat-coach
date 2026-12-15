# Build note: Squat Check

**Live app:** https://squat-coach-lilac.vercel.app
**Repo:** https://github.com/Siddharth308/squat-coach

## Who it is for, and what it does

Squat Check is for a lifter who trains without a coach and wants to know whether their squat matches a coaching standard. A second user is a coach who reviews many clients' videos.

The lifter uploads a side-view video of one set of back squats. For each rep, the app shows:
- where the squat departs from the reference document;
- the evidence: the frame, the measurement, the rule and its source page;
- one cue from the document to try on the next set.

When the video cannot support a judgement, the app says **cannot assess** and gives the reason. It never guesses.

## Architecture

```
video (never leaves the browser)
  → MediaPipe Pose Landmarker, 15 fps          src/pose/
  → plate tracking (user marks the plate once) src/analysis/barTracker.ts
  → measurements per rep                        src/analysis/measure.ts
  → per-rep numbers only → POST /api/assess     src/analysis/toFacts.ts, api/assess.ts
  → verdicts computed from rules.json `check`   src/assess/expected.ts
  → Claude writes explanations and feedback     api/_claude.ts (skill = system prompt)
  → validator checks verdicts, numbers, pages   src/assess/validate.ts
  → overlay on the original video + cards       src/components/
```

The core rule is **the numbers decide, the model writes**:
- Every verdict (meets / does not meet / cannot assess) is computed in code from the `check` in `skill/rules.json`.
- Claude turns the numbers into explanations and feedback for the lifter.
- The validator overrides any verdict that disagrees with the code. It also replaces any number not in the measurements, and drops any page the rule does not cite.
- If there is no API key, or the call fails, the app writes the same findings from templates and labels them "rules-only".

**The skill** is in `skill/`:
- `SKILL.md`: how to assess.
- `rules.json`: 9 criteria. Each has quoted sources with page numbers, whether a side view can judge it, the document's own threshold, the app's assumptions (kept separate), and feedback with pages.

The server reads the rules on every request, so a rule change alters the verdict with no code change and no restart.

## Model and tool choices

| Choice | Why | Rejected |
|---|---|---|
| React + Vite + TypeScript web app | My strongest stack; reviewers can open a link | A mobile app: slower to build and harder to share |
| MediaPipe Pose Landmarker (heavy model), in the browser | 33 landmarks including heel and toe, needed for the midfoot. No video upload, no Python server, $0 per video | A Python/OpenCV backend: a new language, a server to host, video upload costs |
| Plate tracking by circle fit on the rim (Sobel edges) | The rim keeps its shape through the squat. Template matching failed (see `AI_USAGE.md`) | A YOLO object detector: too heavy for the time box |
| Deterministic TypeScript for all measurements and verdicts | Reproducible and testable; a rule edit changes the result predictably | Letting the LLM look at frames or decide verdicts: invented precision that can't be tested |
| Claude `claude-opus-5-5` with structured output (`output_config.format`, JSON schema), prompt caching on the skill, server-side fallback | Typed JSON every time; the large, unchanging skill prompt is cached | Free-text output parsed with regex |
| Vercel: a static site plus one serverless function | The API key stays on the server; free tier | Running my own server |
| Vitest | 40 tests, including the real sample, the oblique video and 9 validator attacks | — |
| Claude Code for building | See `AI_USAGE.md` | — |

## Time spent

| Part | Time |
|---|---|
| Prep (reading the document, finding videos, planning) | 1.5 hours |
| Build, phases 0–4 (2026-12-10 to 2026-12-13) | 6-7 hours |
| Deploy, results UI, evals, write-up (2026-12-13 to 2026-12-15) | 1 hour |

The plan's time box was 6 hours of build plus about 2 hours of prep. The build ran over it by up to an hour.

## Costs

- **Per video:**
  - Pose detection and measurement run in the browser: $0.
  - Hosting is on Vercel's free tier: $0 at this scale.
  - The Claude call is **measured**: one call on the common sample (2 reps), 2026-12-15:
    - $0.092 when the call also writes the prompt cache (the first call within the cache window);
    - $0.059 when the cached skill is reused.

    That is about 7,100 input tokens and 2,700–2,900 output tokens. Output is most of the cost, and it grows with the number of reps.
  - My planning estimate was $0.10–0.25 per video, about 2–4× too high.
- **Build:**
  - Claude Code: covered by my existing Claude subscription, with no separate per-use charge for the build.
  - Claude API during the build: $0.43 in total. That is $0.28 for the live eval (8 cases) plus $0.15 for the two measured calls on the common sample.

## Key trade-offs

1. **The numbers decide, the model writes.**
   - Gained: verdicts are testable, repeatable and can't be hallucinated. The validator is the safety net.
   - Gave up: the model can't use judgement in borderline cases.
   - Why: a wrong verdict costs more than stiff wording.
2. **Pose detection runs in the browser, not on a server.**
   - Gained: privacy (the video is never uploaded) and $0 per video.
   - Gave up: speed depends on the user's device, and the first visit downloads a 30 MB pose model.
3. **The user marks the plate once, by hand.**
   - Gained: a reliable bar track.
   - Gave up: one extra step for the user.
   - Why: automatic detection was the riskiest part of the time box.
4. **"Cannot assess" as a first-class result.**
   - Gained: trust. On the common sample, depth falls within measurement noise, and the app says so.
   - Gave up: fewer confident answers.
5. **My own tolerances, labelled as mine.**
   - The document gives no numbers for bar position, bar drift or hip drive. The app uses 25% of foot length, 25% of foot length and 10°.
   - These are marked as app assumptions in the rules and in the feedback text. They can be changed in one place.
6. **Now against later.**
   - Built now: the side-view checks only.
   - Left for later: a front-view camera for the 5 criteria that a side view can't judge (stance, knees out, gaze, bar placement, grip).

## Results on the evidence videos

| Video | What the app reports |
|---|---|
| Common sample (2 reps) | **Depth:** cannot assess on both reps (hip within 4.3% of thigh length of the knee: measurement noise). **Bar over midfoot:** does not meet (bar 37% and 28% of foot length forward). **Bar path:** does not meet (drift 35% and 41%). **Hip drive:** meets (+4° and +4°). **The 5 side-view-blind criteria:** cannot assess. |
| Difficult: 45° camera, animated lifter (3 reps) | Every rep is flagged "not side-on", so everything is cannot assess, with "re-film from the side". |
| Unsuitable: front squat with camera cuts | 2 reps from the wide shot. About 6 s could not be used because of the cuts, and the app warns about this. |

The bar results on the common sample depend on the app's own 25% tolerance, and both reps are near it (28% and 37%). The app presents them that way.

The evidence is in `docs/evidence/`, with sources credited. How each step was checked is in `docs/BUILD_LOG.md`.

## Known limitations

- **Depth uses joint centres.** The hip and knee joint centres stand in for the hip crease and the top of the kneecap, so depth calls near parallel become "cannot assess".
- **The side-view check is calibrated on two videos only.** Its threshold was set halfway between the common sample and the oblique video.
- **Front squats aren't detected.** The app can't tell a front squat from a back squat. For a front squat, the "back angle" from the hip to the plate is meaningless.
- **Occluded points.** MediaPipe reports high visibility even for points hidden behind the plate (shoulder, hands), so the app avoids those points.
- **Unchecked tolerances.** The tolerances (25%, 25%, 10°) are not validated against a coach's judgement.
- **Citations are text-matched, not expert-reviewed.** A script confirmed that all 17 quotes appear word for word on the PDF pages they cite (`docs/evidence/citation-check.md`). Whether each quote is the *best* support for its rule is my judgement, not a coach's.
- **Claude is measured locally, but the live site doesn't use it yet.** The live eval on 2026-12-15 agreed with the code on 72/72 verdicts, with 0 validator corrections (`evals/results/2026-12-15T08-28-16.json`). But the hosted app has no API key set, so it shows the rules-only text until `ANTHROPIC_API_KEY` is added to the Vercel project.
- **Small eval set.** 8 synthetic cases and 2 real videos is enough to catch regressions, not to estimate accuracy on real lifters.

## With more time

1. Grow the eval set with real videos labelled by a coach, and track agreement over time.
2. Calibrate the tolerances and the side-view check against a coach's labels on 20–30 videos.
3. Add a second (front) camera to cover stance and knees out.
4. Compare two uploads side by side ("did the cue work?"). This closes the form-correction loop.
5. Detect the plate automatically, to remove the marking step.
