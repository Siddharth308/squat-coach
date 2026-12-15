# How I used AI

The main tool was **Claude Code (Claude Opus 5.5)**, used for almost all of the work. My role was to decide what to build, set the rules the AI had to follow, demand evidence before accepting results, and make the calls the AI should not make.

## What I delegated

- **Planning drafts.** First versions of the architecture, the phase plan and the eval cases. I chose between the options and set the time box.
- **Most of the code:**
  - the pose loop;
  - the measurements;
  - the plate tracker;
  - the validator;
  - the API route;
  - the UI;
  - the tests.
- **The first draft of the skill:** `SKILL.md`, and `rules.json` with quotes and page numbers taken from the reference document.
- **Deployment and repo chores:** the Vercel config, the git setup and the README.

## Rules I set before any code

These were standing instructions for the whole build:

1. **No invented thresholds.** Keep what the document says (`documentThreshold`) separate from what the app decides (`appAssumptions`). Never present an app number as a document requirement.
2. **Explain before implementing.** The AI explains each design choice first, and I approve it before code is written.
3. **Verified beats polished.** Every number on screen must trace back to a frame.
4. **Privacy first.** The video stays in the browser. Only numbers go to the server. No secrets in the repo.
5. **The LLM never decides a verdict.** This was my main design call. I didn't trust a model to apply thresholds consistently, so the code decides and the model only writes the words (see `BUILD_NOTE.md`).

## What I inspected, and how

I didn't accept "tests pass" as proof. For each phase I asked for evidence I could look at myself:

| What | How it was checked |
|---|---|
| Landmark placement | Contact sheets of 12 frames per video, with the app's own skeleton drawn on them (`docs/evidence/*-frames.jpg`). Checked joint by joint. |
| Rep count and bottom of each rep | The app found 2 reps with bottoms at 2.13 s and 6.33 s. The bottoms read by eye from the video's frames were about 2.1 s and 6.4 s. The start, bottom and end of each rep are in `docs/evidence/common-bottoms-frames.jpg`. |
| Bar path | Zoomed crops around the tracked point on several frames, plus an independent geometric reference (the plate's top edge plus its radius). |
| Source grounding | A script extracted the text of every page of the PDF and searched for each quote in `rules.json`. All 17 quotes appear word for word on the PDF page they cite, and refPage = pdfPage − 3 holds for every source. The feedback lines are paraphrases, so I checked them by reading the cited pages. Results are in `docs/evidence/citation-check.md`. |
| Final feedback | The validator, tested against 9 hand-made bad outputs (wrong verdict, made-up page, invented "7 cm", unknown rule, and others). I also ran a live rule edit to confirm the verdict flips. |
| Every diff | Read before committing. One sed edit had loosened a filename check (mistake 9 in the log). |

## The mistake that mattered most: the bar tracker was confidently wrong

**What happened.** The first plate tracker used template matching on the patch around the user's click. It:
- passed its synthetic tests;
- reported **118 of 118 frames tracked** on the common sample;
- gave match scores of 0.65–1.0.

By every number it produced, it worked.

**How it was caught.** The rule for the build was that no detector is accepted on its own scores; it must be checked visually. That check meant zoomed crops around the tracked point. They showed the point sitting on the **bar's sleeve tip**, not the plate centre, about 16 px off. We measured it against an independent reference (the plate's top edge plus its radius): the error was **13–39 px**.

The cause: the inside of the plate is nearly uniform, so the only texture the template had to follow was the sleeve. The sleeve moves inside the disc as the perspective changes. The synthetic tests couldn't catch this, because the test plate had a neat centred hub.

**The fix.**
- Replaced the method with a circle fit on the plate's rim, using edge gradients. The rim keeps its shape through the whole squat.
- A frame now counts as tracked only when at least 30% of the rim shows an edge. Otherwise the frame is marked "not tracked" rather than guessed.
- Added a regression test with an off-centre click and a rough size.
- Re-checked the crops: the centre was right on every frame checked, and a sleeve-tip click and a centre click now give the same track.

**Why it matters.** This error would have quietly corrupted three of the four verdicts: bar over midfoot, bar path and hip drive. A confident number is not a correct number. Since then I treat any detector's self-reported confidence as a claim to check, not as evidence.

## Other mistakes caught (15 in total, all in `BUILD_LOG.md`)

- **Wrong citation.** The depth rule was first cited mainly to a figure (p. 2). The rule itself is stated on p. 15. Caught by reading the page.
- **Timestamps that would break on a second video.** MediaPipe needs timestamps that keep increasing for the lifetime of the landmarker. The first draft restarted them at zero for each video.
- **Overlay off the body on portrait videos.** A CSS sizing bug letterboxed the video but stretched the canvas. The exported images looked fine, so only the live player showed the bug.
- **A label claiming more precision than the data has.** "Hip below knee" was shown for a margin of 0.001 with noise of 0.043. The app now says "about level with".
- **The skill promised inputs that don't exist.** `SKILL.md` told the model to expect confidence scores and flags that the app never sends. It was rewritten to match the real data.
- **An explanation that contradicted its verdict after a rule edit.** Caught by running the live rule-change demo, not by the tests.
- **The default plate mark tracked the wrong thing.** The circle started on the shoulder, about 67 px from the plate. Pressing "Track" without moving it reported the bar 138% of foot length ahead; the correct figure is 37%. The app now searches for the plate itself and says whether it found one.

## Selected prompts

Quoted from the build sessions; typos fixed only.

1. **Questioning the plan's verification step** (planning):
   > "There is one line that says, 'Before coding, open each page yourself and confirm the citations.' Do you mean I should open the PDF and see the positions? Could you elaborate on that point?"

   This led to the rule that the AI's citations are claims to check against the page, not facts. That check is now scripted (`docs/evidence/citation-check.md`).

2. **Asking why a result was "cannot assess" instead of accepting it** (results review):
   > "Explain these four params to me, and what is the logic for depth. With a side-on video, why were we not able to calculate the depth?"

   The answer, that hip and knee were within measurement noise, is why the UI now explains every "cannot assess" in plain words.

3. **Challenging the need for the LLM** (design):
   > "If you're not using the Claude API key, then we are not exactly summarizing things, right? The things we are displaying are already in the rule book, and we are just comparing. So is the API key really required?"

   This confirmed the design: code decides every verdict, and Claude only writes the words. The app works without a key, and the live eval later measured what Claude adds.

4. **Product sense before code** (UI):
   > "We have to work on the UI. It's not really user friendly; it's not giving proper context to the user. The user should be able to correct their form, right? Confirm this."

   This turned the results page from a list of 18 cards into a main fix, a per-rep scorecard and a next step.

## What I'd do differently

- **Check citations against the PDF at the start.** My plan said to do this before coding; the scripted check came at the end. It found no errors, but it should have come first.
- **Build a visual check for every detector from day one.** Synthetic tests only prove the code does what the test author imagined.
- **Get the API key before the build.** The live eval ran only at the end. Earlier, it would have replaced my cost estimate ($0.10–0.25 per video) with the real figure (about $0.06) from the start.
