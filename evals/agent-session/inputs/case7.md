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
      "earlyAscentFrame": null,
      "earlyAscentSec": null,
      "depth_margin": 0.15,
      "depth_noise": 0.043,
      "knee_angle_bottom_deg": 48,
      "bar_marked": false,
      "bar_tracked_fraction": null,
      "bar_midfoot_offset": null,
      "bar_horizontal_range": null,
      "back_angle_bottom_deg": null,
      "back_angle_early_ascent_deg": null,
      "back_angle_change_early_ascent": null,
      "problems": [],
      "barProblems": [
        "The bar was not marked."
      ]
    }
  ]
}
```
