# Build log

| Session | Start | End | Phases | Notes |
|---|---|---|---|---|
| 1 | 2026-12-10 11:04 | (fill in) | 0 (scaffold + skill), 1 (upload + pose loop + overlay) | Model loads in ~37 s on first visit; now preloaded on page open |

# AI mistakes caught (for AI_USAGE.md)

1. **Wrong depth citation in the plan.** The plan cited the depth rule mainly to Figure 2-1 (ref p.2). The rule itself, "hips dropping below level with the top of the patellas", is stated on ref p.15 (PDF p.18). Caught by reading the page text. Both are now cited in `rules.json`.
2. **Pose timestamps would break on a second video.** The first draft of `runPose.ts` restarted timestamps at 0 for each video, but MediaPipe's VIDEO mode needs strictly increasing timestamps for the landmarker's lifetime. Fixed with a page-wide clock.

# Session 1 findings: landmark check on real videos (2026-12-10)

Contact sheets in `docs/evidence/*-frames.jpg` (12 evenly spaced frames per video, skeleton drawn by the app's own overlay code).

| Video | Result | What I verified by eye |
|---|---|---|
| common-sample.mp4 (406x720, 7.9 s) | 118 frames, left side, mean visibility 0.93 | Hip, knee, ankle, heel and toe sit on the right joints in all 12 frames. **The plate hides the shoulder, arm and hands**; those points are guesses inside the plate. Two reps; bottoms near 2.1 s and 6.4 s (approximate, from sampled frames). |
| difficult-oblique-animated.mp4 (1280x720, 11.8 s) | 176 frames, mean visibility **0.98** | Tracks the animated lifter, but the camera is at ~45°, so angles and depth are distorted. **High visibility did not flag the bad angle.** |
| unsuitable-front-squat.mp4 (1280x720, 13.9 s) | 208 frames, right side, visibility 0.93 | The video has **camera cuts**: wide shots, then close-ups with the feet or head out of frame. Some frames have no skeleton. It is also a front squat, a different lift. |

## Design changes these findings force
1. **Bar position:** the wrist proxy fails on the common sample (hands hidden). Track the **plate centre** instead; it also stands in for the shoulder when estimating the back angle (the bar sits on the upper back).
2. **Side-view check:** visibility is not enough. Add a camera-angle check, e.g. the left-right hip separation in the image relative to thigh length (near 0 in a true side view).
3. **Framing check per rep:** a rep is assessable only if hip, knee, ankle, heel and toe are detected in its frames; camera cuts must split or invalidate reps.
4. **Occluded points:** MediaPipe reported high visibility for the shoulder even when it was behind the plate, so the visibility score can't be trusted for occluded points.

# Phase 2: measurements

`src/analysis/measure.ts` (deterministic) + `tests/measure.test.ts` (8 tests, using the three real tracks as fixtures).

| Video | Reps | Bottoms | Depth margin ± noise (thigh lengths) | Flags |
|---|---|---|---|---|
| common | 2 | 2.13 s, 6.33 s (hand labels: ~2.1, ~6.4) | +0.001 ±0.043, −0.025 ±0.043 → **within noise** | none |
| oblique | 3 | 2.80, 6.00, 9.47 s | n/a | all reps "not side-on" (hip separation 0.32–0.34) |
| front squat | 2 (wide shot only) | 2.67, 6.27 s | −0.04, −0.10 | "about 6 s could not be used" |

Evidence: `docs/evidence/common-bottoms-frames.jpg` (start, bottom, end of each rep), `docs/evidence/common-measurements.json`.

## More mistakes caught in Phase 2
3. **Side-view threshold set too tight.** First value 0.30; the oblique reps measured 0.32–0.34, too close to call. Moved to 0.25, halfway between the two calibration videos. Still only two videos: a known weakness.
4. **Close-up half of the front-squat video dropped silently.** 47% of frames were unusable with no warning. Added a warning above 20% unusable.
5. **Overlay misaligned on portrait videos.** The player box had `width: 100%` and `max-height: 70vh`, which broke the aspect ratio: the video letterboxed but the canvas stretched, so the skeleton was drawn off the body. Caught by looking at the live player (the exported contact sheets were fine, because they draw at the true ratio). Fixed by deriving the width from the height cap.
6. **Label claimed more precision than the data has.** "Hip below knee line" was shown for a +0.001 margin with ±0.043 noise. Now says "about level with" whenever the margin is within the noise.
7. **"Show bottom" left the video off-screen.** A smooth scroll was cancelled by setting `video.currentTime` in the same tick (Chromium). Now scrolls instantly.

## Known limitations
- Can't tell a front squat from a back squat from pose data alone (the front-squat video's wide shot measures like a normal squat).
- Depth uses the hip and knee *joint centres* as stand-ins for the hip crease and the top of the kneecap.

# Phase 3: bar path (plate tracking)

The user marks the plate once (click its centre, size the circle). `src/analysis/barTracker.ts` follows it through the video. The plate centre gives the bar-over-midfoot offset, the bar's horizontal drift, and (with the hip) the back angle for the hip-drive rule.

## Tracker method, and why it changed
- **v1: template matching (NCC on the square patch around the click).** It passed its synthetic tests and "tracked" 118/118 frames on the common sample, but the crops showed it locked onto **the bar sleeve tip, about 16 px (gray) above the plate centre**, and stayed there. Measured against the plate's geometry (top edge + radius), the error was 13–39 px. Cause: the plate's inside is nearly uniform, so the only texture the template had was the sleeve, which moves inside the disc as perspective changes. And the square patch included the lifter's body.
- **v2 (kept): circle fit on the rim.** For a fixed radius, search near the last position for the centre with the strongest radial edges along the circle. The rim keeps its shape through the squat. The click is snapped within 0.6 × radius, and the radius within ±15%. A frame counts as tracked when ≥30% of the rim shows an edge (it drops to about 40% at the bottom, where the lower rim lies against the lifter's body). Below that the frame is left "not tracked".

| Video | Plate tracked | Notes |
|---|---|---|
| common | 118/118 | Cross on the plate centre in every crop checked (frames 0, 16, 24, 32, 40, 96). A sleeve-tip click and a true-centre click converge on the same track. |
| oblique | 176/176 | Follows the near plate (an ellipse with cut-outs). All reps are already flagged "not side-on", so no bar result is shown. |
| front squat | 112/208 | Tracks the wide shot. Stops at the camera cut instead of guessing. |

Common sample, measured: bar **37% and 28% of foot length in front of the midfoot** at the bottom of reps 1 and 2. Drift was 35% and 41% of foot length. Back angle (hip→plate line) went 57°→61° and 58°→62° early in the ascent (+4°, under the app's 10° chest-first tolerance).

Evidence: `docs/evidence/{common,oblique,frontsquat}-bar-rep*-frames.jpg` (yellow = plate path this rep, green = midfoot at the bottom), `*-mark-frame.jpg`, `*-measurements.json`.

## Mistakes caught in Phase 3
8. **The tracker tracked the wrong thing with full confidence.** v1 reported 118/118 frames with scores of 0.65–1.0 while sitting on the sleeve tip. Synthetic tests can't catch this: the test plate had a centred hub. Caught by enlarging crops around the tracked point, then confirmed with an independent geometric reference. Added a regression test where the click is off-centre.
9. **My regex edit loosened the dev evidence-saver filename check** (a `sed` dropped the backslash in `\.`). Caught in the diff and fixed.
10. **I misread a contact sheet** and almost "fixed" a correct sign: I thought the lifter faced right, but the landmarks show toes at a smaller x than heels. Checked the numbers before changing code.

## Notes for Phase 4
- The measurements JSON still carries bar numbers on reps flagged "not side-on". The UI hides them, but the validator must force "cannot assess" whenever `rep.problems` is non-empty.
- Front squat: the hip→plate "back angle" is meaningless when the bar is in front of the neck. The app can't detect a front squat yet, so the summary should rely on the user confirming the lift type.
- Midfoot tolerance (±25% of foot length) is an app assumption. Both common-sample reps fall just outside it (28–37%), so this call depends on a number the document does not give. It must be presented that way.

# Phase 4: assessment (Claude + validator)

## Design: the numbers decide, the model writes
- `skill/rules.json` gained a machine-readable `check` per assessable rule (metric, comparison, threshold; `checkSemantics` defines them). Thresholds restate the `appAssumptions` text.
- `src/assess/expected.ts` computes the verdict for every (rep, rule) from the check. Deterministic and tested.
- `api/assess.ts` → `api/_claude.ts`: Claude (`claude-opus-5-5`, effort medium, structured output, `fallbacks: "default"` on a safety decline) gets SKILL.md + rules.json as a cached system prompt and the per-rep facts (`src/analysis/toFacts.ts`) as the user message. It never sees the video.
- `src/assess/validate.ts`: verdicts must equal the computed ones (otherwise replaced and logged); frames, values and sources always come from code; feedback must cite one of the rule's own pages; any number in the text must match a measured value or rule threshold (±1); summary pages must be pages the rules cite; missing/unknown/duplicate findings fixed.
- No key, an API error, a refusal or bad JSON → "rules-only" findings from templates (`src/assess/templates.ts`), clearly labelled. The app still works offline and in demos.
- Rules are read from disk per request, so editing `skill/rules.json` changes the verdict on the next run. Checked: setting depth `withinTolerance` to `"meets"` flipped the borderline rep from cannot_assess to meets, with no restart.
- Privacy: the video never leaves the browser; only the per-rep numbers go to the server and to Claude.

## Evals
- `evals/cases.ts`: 8 cases (clean rep, shallow, borderline, not side-on, bar forward and drifting, chest first, bar not marked, rule edit). `tests/assess.test.ts` checks their deterministic verdicts, the real common and oblique runs, and the validator against hand-made bad outputs (wrong verdict, made-up page, invented "7 cm", unknown rule, duplicate, missing finding, feedback on an unassessable rule, bad summary page, network failure). **33 tests pass.**
- `npm run eval` (`evals/live.eval.ts`): the same cases through Claude. Reports raw agreement (the model's own verdicts vs the measurements, before the validator), the validator's corrections, time and cost. **Run on 2026-12-15 (`claude-opus-5-5`, effort medium; `evals/results/2026-12-15T08-28-16.json`):**
- Raw agreement: 72/72 verdicts.
- Validator corrections: 0. All 8 expected checks passed.
- Time: 8–14 s per case.
- Cost: $0.280 in total. That is about $0.023–0.029 per case when the cached skill prompt is reused. The first case pays for writing the cache, at $0.056. The rule-edit case changes the system prompt, so it writes a new cache, at $0.063.
- My earlier estimate of about $0.65 was 2.3× too high.

### Agent run of the skill (2026-12-15, no API key)
With no API key available, Claude (Opus 5.5) ran the skill by hand in a Claude Code session, to show that an agent can follow `SKILL.md` as written.
- **Inputs:** `evals/agent-session/dump.ts` wrote the exact user message the live writer would send for each case (`evals/agent-session/inputs/`). The run covered the 8 eval cases plus the real common and oblique videos.
- **Output:** the agent wrote the findings for the four side-view checks and every summary itself (`evals/agent-session/outputs/agent-outputs.json`). The five side-view-blind rules were filled in with each rule's own `reason`, as SKILL.md step 1 instructs.
- **Scoring:** `evals/agent-session/score.ts` scored the output the same way as `live.eval.ts`. Results are in `evals/results/agent-session-2026-12-15.json`.

**Result:** raw agreement was 117/117 verdicts, with 0 validator corrections and 0 misses on the cases' expected checks.

**How much this proves:**
- It is not a blind test. The same agent wrote the cases, the checks and the validator, and saw the case names. It shows the skill can be followed as written; it does not predict how a fresh model will do.
- It is not the production path. The live app calls the API through `api/_claude.ts`. That path was measured separately by `npm run eval` (72/72, above).
- The validator's ability to catch bad output is tested separately, in the 9 validator tests above.

Common sample, rules-only result: depth cannot assess on both reps (within noise); bar over midfoot and bar path do not meet (37%/28% forward, 35%/41% drift, both against app tolerances); hip drive meets (+4°, +4°); the 5 side-view-blind criteria cannot assess.

### Per-video cost, measured (2026-12-15)
One real call on the common sample's measurements (2 reps), using `evals/agent-session/one-video.ts`:
- $0.092 with a cache write;
- $0.059 with a cache read.

That is 7,107 input tokens and 2,700–2,900 output tokens, with 0 validator corrections both times.

## Mistakes caught in Phase 4
11. **SKILL.md promised inputs that don't exist.** It told the model to expect a confidence score and an observed/estimated flag per measurement; the app sends neither. Rewritten to match the real facts and the `check` field.
12. **Explanation contradicted the verdict after a rule edit.** With "within noise counts as meets", the template still said "the app cannot tell". Caught by running the live rule-edit demo, not by the tests. Template fixed.
13. **Summary named the criterion, not the fix** ("most important to fix: the bar stays vertically over…"). Now quotes the rule's own feedback cue with its page.
14. **The default plate mark tracked the wrong thing.** Found while testing the new results UI. The marker started on the shoulder landmark, about 67 px below the plate centre on the common sample, which is beyond the tracker's snap. Pressing "Track the bar" without moving it reported the bar 138% of foot length ahead; the correct figure is 37%. Fix: `findPlate` searches around the shoulder for the most plate-like rim and places the circle there. The UI says whether it found a plate or needs the user to place the circle.
15. **First version of `findPlate` picked the far plate on the angled video.** Both plates were in view, and on that frame the far one won. Fix: among circles scoring at least 75% of the best, take the largest, since the near plate always looks bigger. Checked by pressing Track without touching the circle on all three clips:
    - common: 118/118 frames tracked, 36%;
    - oblique: near plate, 176/176;
    - front squat: 114/208, stopping at the camera cut as before.
