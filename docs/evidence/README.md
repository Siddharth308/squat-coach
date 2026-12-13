# Evidence

Annotated frames and measurements produced by the app from three public YouTube videos. The videos themselves are **not** in this repository; the frames below are reduced, annotated stills used only to show what the analysis measured. All rights to the original footage remain with its creators.

| Prefix | Source video | Role |
|---|---|---|
| `common-*` | [Back Squat (side view)](https://www.youtube.com/shorts/TRvg083BrXY), FostaFit | The assignment's common sample |
| `oblique-*` | [How to do a Barbell Back Squat](https://www.youtube.com/watch?v=-bJIpOq-LWk) | Difficult: ~45° camera angle, 3D-animated lifter |
| `frontsquat-*` | [How To Do A Barbell front squat](https://www.youtube.com/watch?v=Q1Ypb8ZNzI4) | Unsuitable: camera cuts, and a different lift |

## Files
- `*-frames.jpg`: evenly spaced frames with the tracked skeleton (Phase 1 landmark check).
- `common-bottoms-frames.jpg`: start, bottom and end of each rep (Phase 2).
- `*-bar-repN-frames.jpg`: one rep with the tracked plate path (yellow) and the midfoot line at the bottom (green dashed) (Phase 3).
- `*-mark-frame.jpg`: the frame on which the plate was marked.
- `*-track.json`: raw pose landmarks per frame. `*-measurements.json`: the app's measurements (input to the assessment).

How each was produced and what was checked: see `../BUILD_LOG.md`.
