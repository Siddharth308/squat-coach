import { describe, expect, test } from "vitest";
import { findPlate, trackBar } from "../src/analysis/barTracker";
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

describe("findPlate", () => {
  const win = { left: 50, right: 50, up: 60, down: 30 };

  test("finds the plate when the guess (the shoulder) is well below it, with a rough radius", () => {
    // Regression: on the common sample the shoulder guess sat about one plate-radius below the
    // plate centre, beyond trackBar's snap, and the tracker followed the wrong thing.
    const frames = makeFrames([{ x: 60, y: 60 }]);
    const p = findPlate(frames, 0, { x: 62, y: 80 }, 19, win)!;
    expect(Math.abs(p.x - 60)).toBeLessThan(1.5);
    expect(Math.abs(p.y - 60)).toBeLessThan(1.5);
    expect(Math.abs(p.radius - 15)).toBeLessThan(2.5);
    // The found mark then tracks cleanly.
    expect(trackBar(frames, 0, p, p.radius)[0]).not.toBeNull();
  });

  test("works in video pixels when the gray frames are downscaled", () => {
    const frames = makeFrames([{ x: 60, y: 60 }], 120, 200, 15, 2);
    const p = findPlate(frames, 0, { x: 124, y: 160 }, 34, { left: 100, right: 100, up: 120, down: 60 })!;
    expect(Math.abs(p.x - 120)).toBeLessThan(3);
    expect(Math.abs(p.y - 120)).toBeLessThan(3);
  });

  test("prefers the bigger (nearer) plate when two are in view", () => {
    // Angled shots show the far plate past the lifter's head; it is smaller but can have the cleaner edge.
    const w = 160, h = 200;
    const img = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const near = Math.hypot(i - 100, j - 60) < 16;
      const far = Math.hypot(i - 50, j - 60) < 12;
      img[j * w + i] = near ? 40 : far ? 10 : 200; // the far plate has the stronger edge (190 vs 160 contrast)
    }
    const p = findPlate({ width: w, height: h, scale: 1, data: [img] }, 0, { x: 75, y: 80 }, 14, { left: 50, right: 50, up: 40, down: 20 })!;
    expect(Math.abs(p.x - 100)).toBeLessThan(2);
  });

  test("returns null when there is no plate in the window", () => {
    const blank: GrayFrames = { width: 120, height: 200, scale: 1, data: [new Uint8Array(120 * 200).map((_, i) => 140 + (((i % 120) * 7 + Math.floor(i / 120) * 13) % 40))] };
    expect(findPlate(blank, 0, { x: 60, y: 80 }, 15, win)).toBeNull();
  });
});
