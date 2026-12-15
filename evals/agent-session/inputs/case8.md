Assess every rep against every rule. There are 1 reps and 9 rules (depth, bar_over_midfoot, bar_path_vertical, hip_drive, stance, knees_out, eye_gaze, bar_placement, grip), so return exactly 9 findings.
Each rule's `check` field states exactly how its number decides the result; apply it as written.
If a rep has `problems`, every rule for that rep is cannot_assess. If a rule's metric is null, the result is cannot_assess; use `barProblems` to say why when the bar is involved.
Quote numbers only from the measurements or the rules. Units: depth_margin and depth_noise are fractions of thigh length; bar_midfoot_offset and bar_horizontal_range are fractions of foot length (say them as percentages); angles are degrees.

## measurements
```json
{
  "fps": 15,
  "durationSec": 4,
  "videoProblems": [],
  "reps": [
    {
      "rep": 1,
      "startSec": 0.67,
      "endSec": 3.27,
      "bottomFrame": 32,
      "bottomSec": 2.13,
      "earlyAscentFrame": 38,
      "earlyAscentSec": 2.53,
      "depth_margin": 0.01,
      "depth_noise": 0.043,
      "knee_angle_bottom_deg": 48,
      "bar_marked": true,
      "bar_tracked_fraction": 1,
      "bar_midfoot_offset": 0.05,
      "bar_horizontal_range": 0.12,
      "back_angle_bottom_deg": 57,
      "back_angle_early_ascent_deg": 60,
      "back_angle_change_early_ascent": 3,
      "problems": [],
      "barProblems": []
    }
  ]
}
```

## Rule edit for this run
The depth rule's check is replaced by:
{"metric":"depth_margin","kind":"at_least","threshold":0,"tolerance":"depth_noise","withinTolerance":"meets"}
