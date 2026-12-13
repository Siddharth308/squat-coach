import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { angleDeg, measure, median, smooth } from "../src/analysis/measure";
import type { PoseTrack } from "../src/pose/runPose";
import type { Side } from "../src/pose/side";

function load(name: string): { track: PoseTrack; side: Side } {
  const t = JSON.parse(readFileSync(`tests/fixtures/${name}-track.json`, "utf8"));
  return { track: t, side: t.side };
}

describe("helpers", () => {
  test("angleDeg", () => {
    expect(angleDeg({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(90);
    expect(angleDeg({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(180);
  });
  test("smooth keeps length and averages", () => {
    expect(smooth([0, 0, 10, 0, 0], 3)).toEqual([0, 10 / 3, 10 / 3, 10 / 3, 0]);
  });
  test("median", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

// Ground truth for the common sample: hand-labelled from the video (see docs/BUILD_LOG.md).
describe("common sample (true side view)", () => {
  const { track, side } = load("common");
  const m = measure(track, side);

  test("finds the two reps at the hand-labelled bottoms", () => {
    expect(m.reps).toHaveLength(2);
    expect(m.reps[0].bottomSec).toBeCloseTo(2.1, 0);
    expect(m.reps[1].bottomSec).toBeCloseTo(6.4, 0);
  });
  test("every rep is assessable and side-on", () => {
    for (const r of m.reps) {
      expect(r.problems).toEqual([]);
      expect(r.hipSeparation).toBeLessThan(m.params.maxHipSeparation);
    }
    expect(m.problems).toEqual([]);
  });
  test("depth is borderline: both margins sit inside the noise band", () => {
    for (const r of m.reps) {
      expect(Math.abs(r.depth.margin)).toBeLessThan(r.depth.noise);
      expect(r.depth.quality).toBe("estimated");
    }
  });
});

describe("oblique animated video (~45° camera)", () => {
  const { track, side } = load("oblique");
  const m = measure(track, side);

  test("finds three reps but flags every one as not side-on", () => {
    expect(m.reps).toHaveLength(3);
    for (const r of m.reps) {
      expect(r.problems.join(" ")).toMatch(/not side-on/);
    }
  });
});

describe("front squat video with camera cuts", () => {
  const { track, side } = load("frontsquat");
  const m = measure(track, side);

  test("analyses only the wide shot and warns about the unusable part", () => {
    expect(m.reps).toHaveLength(2);
    expect(m.reps.every((r) => r.endSec < 8)).toBe(true);
    expect(m.problems.join(" ")).toMatch(/could not be used/);
  });
});
