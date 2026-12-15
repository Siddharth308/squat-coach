# Citation check (2026-12-15)

Every source quote in `skill/rules.json` was searched for, as full text, in the reference document (the pages appended to `AI_Engineer_Hiring_Assignment.pdf`, 38 PDF pages). Matching ignores case, quote marks, dash style and line breaks only.

Run it again with:

```bash
osascript -l JavaScript scripts/pdf-pages.jxa.js <path-to-pdf> > pages.json   # macOS: extracts each page's text
node scripts/check-citations.mjs pages.json
```

## Quotes

| Rule | Quote (start) | Cited ref p. (PDF p.) | Found on PDF p. | Result |
|---|---|---|---|---|
| depth | "Correctly is deep, with hips dropping below level …" | 15 (18) | 18 | OK |
| depth | "The B side of the plane formed by these two points…" | 2 (5) | 5 | OK |
| bar_over_midfoot | "the midfoot is exactly halfway between either end …" | 8 (11) | 11 | OK |
| bar_over_midfoot | "“good technique” in barbell training is easily and…" | 11 (14) | 14 | OK |
| bar_over_midfoot | "Flopping forward allows the bar to drop forward of…" | 32 (35) | 35 | OK |
| bar_path_vertical | "a straight vertical line is also the most efficien…" | 6 (9) | 9 | OK |
| bar_path_vertical | "Keeping the 315-pound bar directly over the midfoo…" | 11 (14) | 14 | OK |
| hip_drive | "driving your butt straight up, not forward, out of…" | 32 (35) | 35 | OK |
| hip_drive | "The back angle during the drive up from the bottom…" | 32 (35) | 35 | OK |
| hip_drive | "Hip drive: You will lift your chest instead of dri…" | 35 (38) | 38 | OK |
| stance | "the heels about shoulder width apart and the toes …" | 19 (22) | 22 | OK |
| knees_out | "your knees are tracking parallel to your feet…" | 33 (36) | 36 | OK |
| knees_out | "Knee position: You will fail to shove your knees o…" | 35 (38) | 38 | OK |
| eye_gaze | "Put your chin down slightly and look at a point on…" | 24 (27) | 27 | OK |
| bar_placement | "right below the spine of the scapula…" | 13 (16) | 16 | OK |
| grip | "A comparison of wide and narrow grips…" | 28 (31) | 31 | OK |
| grip | "Wrist alignment on the bar…" | 29 (32) | 32 | OK |

All quotes found on their cited page.

## Feedback lines

Feedback in `rules.json` paraphrases the document, so the script can't match it word for word. Each line was checked by reading the cited page:

| Rule | Feedback page | What the page says |
|---|---|---|
| depth | ref 33 | Do not accept anything less than full depth; sit back, lean forward, shove the knees out. |
| depth | ref 35 | Lists the usual errors, including knees not shoved out and stance. |
| bar_over_midfoot | ref 32 | Keep the bar balanced over the midfoot. |
| bar_path_vertical | ref 6 | Horizontal bar motion is not work against gravity; a straight vertical line is the most efficient path. |
| hip_drive | ref 23 | Drive the hips up out of the bottom, and look at a spot on the floor, not up. |
| hip_drive | ref 35 | Lifting the chest instead of driving the hips "will kill your power". |

## What this does not check

It confirms each quote exists on the page it cites. It does not judge whether that quote is the best support for the rule; that is a coaching judgement.
