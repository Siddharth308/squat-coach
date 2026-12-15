Assess every rep against every rule. There are 3 reps and 9 rules (depth, bar_over_midfoot, bar_path_vertical, hip_drive, stance, knees_out, eye_gaze, bar_placement, grip), so return exactly 27 findings.
Each rule's `check` field states exactly how its number decides the result; apply it as written.
If a rep has `problems`, every rule for that rep is cannot_assess. If a rule's metric is null, the result is cannot_assess; use `barProblems` to say why when the bar is involved.
Quote numbers only from the measurements or the rules. Units: depth_margin and depth_noise are fractions of thigh length; bar_midfoot_offset and bar_horizontal_range are fractions of foot length (say them as percentages); angles are degrees.

## measurements
```json
{
  "fps": 15,
  "durationSec": 11.73,
  "videoProblems": [],
  "reps": [
    {
      "rep": 1,
      "startSec": 1.53,
      "endSec": 3.53,
      "bottomFrame": 42,
      "bottomSec": 2.8,
      "earlyAscentFrame": 48,
      "earlyAscentSec": 3.2,
      "depth_margin": -0.103,
      "depth_noise": 0.031,
      "knee_angle_bottom_deg": 64,
      "bar_marked": true,
      "bar_tracked_fraction": 1,
      "bar_midfoot_offset": -0.322,
      "bar_horizontal_range": 0.279,
      "back_angle_bottom_deg": 74.8,
      "back_angle_early_ascent_deg": 76.6,
      "back_angle_change_early_ascent": 1.8,
      "problems": [
        "The camera is not side-on for this rep, so angles and depth would be distorted."
      ],
      "barProblems": []
    },
    {
      "rep": 2,
      "startSec": 5.13,
      "endSec": 6.73,
      "bottomFrame": 90,
      "bottomSec": 6,
      "earlyAscentFrame": 97,
      "earlyAscentSec": 6.47,
      "depth_margin": -0.18,
      "depth_noise": 0.031,
      "knee_angle_bottom_deg": 68,
      "bar_marked": true,
      "bar_tracked_fraction": 1,
      "bar_midfoot_offset": -0.397,
      "bar_horizontal_range": 0.29,
      "back_angle_bottom_deg": 76.2,
      "back_angle_early_ascent_deg": 76.9,
      "back_angle_change_early_ascent": 0.7,
      "problems": [
        "The camera is not side-on for this rep, so angles and depth would be distorted."
      ],
      "barProblems": []
    },
    {
      "rep": 3,
      "startSec": 8.47,
      "endSec": 10.13,
      "bottomFrame": 142,
      "bottomSec": 9.47,
      "earlyAscentFrame": 148,
      "earlyAscentSec": 9.87,
      "depth_margin": -0.156,
      "depth_noise": 0.031,
      "knee_angle_bottom_deg": 68,
      "bar_marked": true,
      "bar_tracked_fraction": 1,
      "bar_midfoot_offset": -0.346,
      "bar_horizontal_range": 0.299,
      "back_angle_bottom_deg": 75.9,
      "back_angle_early_ascent_deg": 75.9,
      "back_angle_change_early_ascent": 0,
      "problems": [
        "The camera is not side-on for this rep, so angles and depth would be distorted."
      ],
      "barProblems": []
    }
  ]
}
```
