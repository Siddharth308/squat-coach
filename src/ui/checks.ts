/** Plain-language names for the rules, shared by the upload page and the results. */
import type { Result } from "../assess/types";

/** The four criteria a side view can measure, in the lifter's words. */
export const CHECKS: Record<string, { name: string; what: string }> = {
  depth: { name: "Depth", what: "At the bottom, your hips drop below the top of your knees." },
  bar_over_midfoot: { name: "Bar over mid-foot", what: "At the bottom, the bar sits over the middle of your foot." },
  bar_path_vertical: { name: "Straight bar path", what: "The bar moves straight up and down, not forward and back." },
  hip_drive: { name: "Hips lead", what: "Out of the bottom, your hips drive up before your chest lifts." },
};

/** Criteria a side view cannot judge. */
export const NOT_CHECKED: Record<string, string> = {
  stance: "Stance width and toe angle",
  knees_out: "Knees pushed out",
  eye_gaze: "Where you look",
  bar_placement: "Bar position on your back",
  grip: "Grip and wrists",
};

export const VERDICT: Record<Result, { word: string; icon: string; formal: string }> = {
  meets: { word: "Good", icon: "✓", formal: "Meets" },
  does_not_meet: { word: "Needs work", icon: "✗", formal: "Does not meet" },
  cannot_assess: { word: "Couldn't check", icon: "?", formal: "Cannot assess" },
};

const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;

/** A measured value in words, e.g. "37% of foot length in front of mid-foot". */
export function measuredWords(name: string | null, v: number | null): string | null {
  if (name === null || v === null) return null;
  switch (name) {
    case "depth_margin": return `Hip ${pct(v)} of thigh length ${v >= 0 ? "below" : "above"} the knee`;
    case "bar_midfoot_offset": return `Bar ${pct(v)} of foot length ${v >= 0 ? "in front of" : "behind"} mid-foot`;
    case "bar_horizontal_range": return `Bar moved ${pct(v)} of foot length forward and back`;
    case "back_angle_change_early_ascent": return `Back angle changed by ${v > 0 ? "+" : ""}${v}° leaving the bottom`;
    default: return `${name}: ${v}`;
  }
}
