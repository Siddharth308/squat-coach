Assess every rep against every rule. There are 2 reps and 9 rules (depth, bar_over_midfoot, bar_path_vertical, hip_drive, stance, knees_out, eye_gaze, bar_placement, grip), so return exactly 18 findings.
Each rule's `check` field states exactly how its number decides the result; apply it as written.
If a rep has `problems`, every rule for that rep is cannot_assess. If a rule's metric is null, the result is cannot_assess; use `barProblems` to say why when the bar is involved.
Quote numbers only from the measurements or the rules. Units: depth_margin and depth_noise are fractions of thigh length; bar_midfoot_offset and bar_horizontal_range are fractions of foot length (say them as percentages); angles are degrees.

## measurements
```json
{
  "fps": 15,
  "durationSec": 7.87,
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
      "depth_margin": 0.001,
      "depth_noise": 0.043,
      "knee_angle_bottom_deg": 51,
      "bar_marked": true,
      "bar_tracked_fraction": 1,
      "bar_midfoot_offset": 0.367,
      "bar_horizontal_range": 0.349,
      "back_angle_bottom_deg": 56.8,
      "back_angle_early_ascent_deg": 60.6,
      "back_angle_change_early_ascent": 3.8,
      "problems": [],
      "barProblems": []
    },
    {
      "rep": 2,
      "startSec": 4.73,
      "endSec": 7.4,
      "bottomFrame": 95,
      "bottomSec": 6.33,
      "earlyAscentFrame": 101,
      "earlyAscentSec": 6.73,
      "depth_margin": -0.025,
      "depth_noise": 0.043,
      "knee_angle_bottom_deg": 53,
      "bar_marked": true,
      "bar_tracked_fraction": 1,
      "bar_midfoot_offset": 0.278,
      "bar_horizontal_range": 0.409,
      "back_angle_bottom_deg": 58.5,
      "back_angle_early_ascent_deg": 62.5,
      "back_angle_change_early_ascent": 4,
      "problems": [],
      "barProblems": []
    }
  ]
}
```
