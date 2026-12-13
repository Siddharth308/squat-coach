/** Converts the app's measurements into the compact per-rep facts the assessor works from. */
import type { AssessInput, RepFacts } from "../assess/types";
import type { Measurements } from "./measure";

const round = (v: number | null | undefined, digits = 3) => (v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(digits)));

export function toFacts(m: Measurements): AssessInput {
  const reps: RepFacts[] = m.reps.map((r) => {
    const b = r.bar;
    return {
      rep: r.rep,
      startSec: round(r.startSec, 2)!,
      endSec: round(r.endSec, 2)!,
      bottomFrame: r.bottomFrame,
      bottomSec: round(r.bottomSec, 2)!,
      earlyAscentFrame: b?.earlyAscentFrame ?? null,
      earlyAscentSec: b?.earlyAscentFrame != null ? round(b.earlyAscentFrame / m.fps, 2) : null,
      depth_margin: round(r.depth.margin),
      depth_noise: round(r.depth.noise),
      knee_angle_bottom_deg: Math.round(r.kneeAngleDeg),
      bar_marked: b !== null,
      bar_tracked_fraction: round(b?.trackedFraction, 2),
      bar_midfoot_offset: round(b?.midfootOffset),
      bar_horizontal_range: round(b?.horizontalRange),
      back_angle_bottom_deg: round(b?.backAngleBottomDeg, 1),
      back_angle_early_ascent_deg: round(b?.backAngleEarlyAscentDeg, 1),
      back_angle_change_early_ascent: round(b?.backAngleChangeDeg, 1),
      problems: r.problems,
      barProblems: b === null ? ["The bar was not marked."] : b.problems,
    };
  });
  return { fps: m.fps, durationSec: round(m.durationSec, 2)!, videoProblems: m.problems, reps };
}
