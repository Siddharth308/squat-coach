import { describe, expect, test } from "vitest";
import { trackBar } from "../src/analysis/barTracker";
import type { GrayFrames } from "../src/pose/runPose";

/** Synthetic frames: a dark disc with a light hub (like a plate) on a textured background. */
function makeFrames(path: { x: number; y: number }[], w = 120, h = 200, r = 15, scale = 1): GrayFrames {
  const data = path.map(({ x, y }) => {
    const img = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const d = Math.hypot(i - x, j - y);
        const background = 140 + ((i * 7 + j * 13) % 40); // fixed texture, not moving
        img[j * w + i] = d < 3 ? 200 : d < r ? 25 : background;
      }
    }
    return img;
  });
  return { width: w, height: h, scale, data };
}

describe("trackBar", () => {
  test("follows a plate moving down and back up, with a small forward drift", () => {
    const path = Array.from({ length: 30 }, (_, k) => {
      const t = k < 15 ? k : 29 - k;
      return { x: 60 + t * 0.4, y: 50 + t * 5 };
    });
    const out = trackBar(makeFrames(path), 0, path[0], 15);
    for (const [k, p] of path.entries()) {
      expect(out[k]).not.toBeNull();
      expect(Math.abs(out[k]!.x - p.x)).toBeLessThan(1);
      expect(Math.abs(out[k]!.y - p.y)).toBeLessThan(1);
    }
  });

  test("tracks backwards from a marked frame in the middle", () => {
    const path = Array.from({ length: 20 }, (_, k) => ({ x: 60, y: 40 + k * 4 }));
    const out = trackBar(makeFrames(path), 10, path[10], 15);
    expect(out[0]!.y).toBeCloseTo(40, 0);
    expect(out[19]!.y).toBeCloseTo(116, 0);
  });

  test("reports frames as not tracked when the plate disappears, instead of guessing", () => {
    const path = Array.from({ length: 20 }, (_, k) => ({ x: 60, y: k < 10 ? 60 : -100 }));
    const out = trackBar(makeFrames(path), 0, path[0], 15);
    expect(out.slice(0, 10).every((p) => p !== null)).toBe(true);
    expect(out.slice(10).every((p) => p === null)).toBe(true);
  });

  test("converts between gray and video pixels", () => {
    const path = Array.from({ length: 5 }, (_, k) => ({ x: 60, y: 50 + k * 3 }));
    const frames = makeFrames(path, 120, 200, 15, 2); // video is twice the gray size
    const out = trackBar(frames, 0, { x: 120, y: 100 }, 30);
    expect(out[4]!.y).toBeCloseTo(124, 0);
  });

  test("snaps an off-centre click and a rough radius to the plate rim", () => {
    // Regression: a click on the bar sleeve, about half a radius above the plate centre,
    // used to lock onto the wrong spot and drift (see docs/BUILD_LOG.md).
    const path = Array.from({ length: 10 }, (_, k) => ({ x: 60, y: 60 + k * 4 }));
    const out = trackBar(makeFrames(path), 0, { x: 61, y: 52 }, 13);
    for (const [k, p] of path.entries()) {
      expect(Math.hypot(out[k]!.x - p.x, out[k]!.y - p.y)).toBeLessThan(1);
    }
  });
});
