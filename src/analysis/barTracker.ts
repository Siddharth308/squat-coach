/**
 * Tracks the end of the barbell (the weight plate) through the video.
 *
 * Method: a circle fit with a known radius. The user marks the plate and sets its radius on one
 * frame. In every frame we search near the previous position for the centre where the image has
 * the strongest edges along a circle of that radius (the plate's rim against whatever is behind it).
 *
 * Why the rim and not the plate's appearance: the inside of a plate is nearly uniform and its only
 * texture (the bar sleeve) shifts inside the disc as perspective changes, so appearance-based
 * template matching drifted or lost the plate (see docs/BUILD_LOG.md). The rim keeps the same shape
 * and size throughout a squat because the plate moves in a plane facing the camera.
 *
 * Confidence = the fraction of the rim that shows a clear edge. Frames below MIN_SUPPORT are
 * reported as not tracked (null) rather than guessed.
 */
import type { GrayFrames } from "../pose/runPose";

export interface BarPoint {
  /** Plate centre in original video pixels. */
  x: number;
  y: number;
  /** Fraction of the rim with a clear edge, 0..1. */
  score: number;
}

export const BAR_PARAMS = {
  /** Points sampled around the rim. */
  rimPoints: 72,
  /** Minimum edge strength (grey levels per pixel) for a rim point to count as "on an edge". */
  edgeThreshold: 12,
  /** A frame counts as tracked when at least this fraction of the rim shows an edge. */
  minSupport: 0.3,
  /** findPlate: circles scoring at least this share of the best count as plates; the largest wins. */
  plateFindRatio: 0.75,
  /** Stop tracking in one direction after this many consecutive lost frames. */
  maxConsecutiveMisses: 5,
  /** Search radius per frame, as a fraction of the plate radius. */
  searchFraction: 0.6,
  /** On the marked frame, the click is refined within this fraction of the radius… */
  snapFraction: 0.6,
  /** …and the radius within ± this fraction. */
  radiusSnap: 0.15,
} as const;

/** Sobel gradients of one frame, computed lazily and cached. */
class Gradients {
  private cache = new Map<number, { gx: Float32Array; gy: Float32Array }>();
  private frames: GrayFrames;
  constructor(frames: GrayFrames) {
    this.frames = frames;
  }
  get(f: number) {
    let g = this.cache.get(f);
    if (!g) {
      g = sobel(this.frames.data[f], this.frames.width, this.frames.height);
      this.cache.set(f, g);
    }
    return g;
  }
}

function sobel(img: Uint8Array, w: number, h: number) {
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const a = img[i - w - 1], b = img[i - w], c = img[i - w + 1];
      const d = img[i - 1], f = img[i + 1];
      const g = img[i + w - 1], hh = img[i + w], k = img[i + w + 1];
      gx[i] = (c + 2 * f + k - a - 2 * d - g) / 8;
      gy[i] = (g + 2 * hh + k - a - 2 * b - c) / 8;
    }
  }
  return { gx, gy };
}

/** Edge evidence along a circle: mean radial edge strength and the fraction of the rim above threshold. */
export function rimScore(
  g: { gx: Float32Array; gy: Float32Array },
  w: number,
  h: number,
  cx: number,
  cy: number,
  r: number,
): { strength: number; support: number } {
  const n = BAR_PARAMS.rimPoints;
  let strength = 0;
  let onEdge = 0;
  let counted = 0;
  for (let k = 0; k < n; k++) {
    const t = (2 * Math.PI * k) / n;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const x = Math.round(cx + r * c);
    const y = Math.round(cy + r * s);
    if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue; // off-screen rim points count as missing
    counted++;
    const i = y * w + x;
    // Only the radial component counts: the rim's edge runs across the radius.
    const radial = Math.abs(g.gx[i] * c + g.gy[i] * s);
    strength += radial;
    if (radial >= BAR_PARAMS.edgeThreshold) onEdge++;
  }
  return { strength: counted ? strength / n : 0, support: onEdge / n };
}

/** Best centre near (px, py) for a fixed radius: integer grid search, then a parabolic sub-pixel fit. */
function bestCentre(g: { gx: Float32Array; gy: Float32Array }, w: number, h: number, px: number, py: number, r: number, radius: number) {
  let best = { x: px, y: py, strength: -1, support: 0 };
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius) continue;
      const s = rimScore(g, w, h, px + dx, py + dy, r);
      if (s.strength > best.strength) best = { x: px + dx, y: py + dy, ...s };
    }
  }
  const at = (x: number, y: number) => rimScore(g, w, h, x, y, r).strength;
  const sub = (a: number, b: number, c: number) => {
    const d = a - 2 * b + c;
    return d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / d)) : 0;
  };
  return {
    x: best.x + sub(at(best.x - 1, best.y), best.strength, at(best.x + 1, best.y)),
    y: best.y + sub(at(best.x, best.y - 1), best.strength, at(best.x, best.y + 1)),
    ix: best.x,
    iy: best.y,
    support: best.support,
  };
}

/**
 * Tracks the plate forwards and backwards from the frame the user marked.
 * @param init plate centre in original video pixels on `initFrame`, as the user clicked it
 * @param radius plate radius in original video pixels, as the user set it
 * @returns one entry per frame: the plate centre, or null where it was not tracked
 */
export function trackBar(
  gray: GrayFrames,
  initFrame: number,
  init: { x: number; y: number },
  radius: number,
): (BarPoint | null)[] {
  const { width: w, height: h, scale, data } = gray;
  const grads = new Gradients(gray);
  const out: (BarPoint | null)[] = data.map(() => null);

  // Snap the click and the radius to the plate rim on the marked frame.
  const r0 = radius / scale;
  let fit = { x: init.x / scale, y: init.y / scale, ix: Math.round(init.x / scale), iy: Math.round(init.y / scale), support: 0, r: r0 };
  let bestStrength = -1;
  const g0 = grads.get(initFrame);
  for (let r = r0 * (1 - BAR_PARAMS.radiusSnap); r <= r0 * (1 + BAR_PARAMS.radiusSnap); r += 1) {
    const c = bestCentre(g0, w, h, Math.round(init.x / scale), Math.round(init.y / scale), r, Math.max(2, Math.round(r0 * BAR_PARAMS.snapFraction)));
    const s = rimScore(g0, w, h, c.ix, c.iy, r).strength;
    if (s > bestStrength) {
      bestStrength = s;
      fit = { ...c, r };
    }
  }
  if (fit.support < BAR_PARAMS.minSupport) return out; // no plate-like rim where the user clicked
  out[initFrame] = { x: fit.x * scale, y: fit.y * scale, score: fit.support };

  const r = fit.r;
  const searchRadius = Math.max(3, Math.round(r * BAR_PARAMS.searchFraction));
  for (const step of [1, -1]) {
    let px = fit.ix;
    let py = fit.iy;
    let misses = 0;
    for (let f = initFrame + step; f >= 0 && f < data.length; f += step) {
      const m = bestCentre(grads.get(f), w, h, px, py, r, searchRadius);
      if (m.support >= BAR_PARAMS.minSupport) {
        out[f] = { x: m.x * scale, y: m.y * scale, score: m.support };
        px = m.ix;
        py = m.iy;
        misses = 0;
      } else if (++misses >= BAR_PARAMS.maxConsecutiveMisses) {
        break; // lost: leave the remaining frames as not tracked
      }
    }
  }
  return out;
}


/**
 * Finds the most plate-like circle near a guess on one frame, to pre-place the marker.
 * The pose model only gives the shoulder, and the plate centre can sit a plate-radius or more
 * away from it: too far for trackBar's snap (see docs/BUILD_LOG.md), so a user who accepts an
 * unmoved guess would track the wrong thing. This searches a window around the guess, at radii
 * within ±35% of the expected plate radius. Coordinates are video pixels.
 * Returns null when nothing in the window has enough rim support; the UI then keeps the guess
 * and the user must place the circle.
 */
export function findPlate(
  gray: GrayFrames,
  frame: number,
  around: { x: number; y: number },
  radius: number,
  window: { left: number; right: number; up: number; down: number },
): { x: number; y: number; radius: number; support: number } | null {
  const { width: w, height: h, scale } = gray;
  const g = sobel(gray.data[frame], w, h);
  const r0 = radius / scale;
  const step = Math.max(1, Math.round(r0 / 12));
  const cx = Math.round(around.x / scale);
  const cy = Math.round(around.y / scale);
  const candidates: { x: number; y: number; r: number; strength: number }[] = [];
  for (let r = Math.max(4, r0 * 0.65); r <= r0 * 1.35; r += Math.max(1, r0 / 15)) {
    for (let y = cy - Math.round(window.up / scale); y <= cy + Math.round(window.down / scale); y += step) {
      for (let x = cx - Math.round(window.left / scale); x <= cx + Math.round(window.right / scale); x += step) {
        const s = rimScore(g, w, h, x, y, r);
        if (s.support >= BAR_PARAMS.minSupport) candidates.push({ x, y, r, strength: s.strength });
      }
    }
  }
  if (!candidates.length) return null;
  // Both plates can be in view (the far one past the lifter's head on an angled shot), and the far
  // one can have the cleaner edge. The near plate, the one to track, always looks bigger, so take
  // the largest circle among those scoring close to the best.
  const top = Math.max(...candidates.map((c) => c.strength));
  let best = candidates[0];
  for (const c of candidates) {
    if (c.strength < top * BAR_PARAMS.plateFindRatio) continue;
    if (best.strength < top * BAR_PARAMS.plateFindRatio || c.r > best.r || (c.r === best.r && c.strength > best.strength)) best = c;
  }
  if (!best) return null;
  const c = bestCentre(g, w, h, best.x, best.y, best.r, step);
  return { x: c.x * scale, y: c.y * scale, radius: best.r * scale, support: c.support };
}
