/**
 * Turns a pose track into per-repetition measurements.
 *
 * Everything here is deterministic: the same track always gives the same numbers.
 * Algorithm parameters live in PARAMS. They control *detection* (what counts as a rep,
 * a camera cut, a usable frame); they are not squat standards. Standards and their
 * tolerances live in skill/rules.json.
 */
import type { PoseFrame, PoseTrack } from "../pose/runPose";
import type { BarPoint } from "./barTracker";
import { SIDE_INDICES, type Side } from "../pose/side";

export const PARAMS = {
  /** Minimum landmark visibility for hip, knee, ankle, heel and toe to use a frame. */
  minVisibility: 0.5,
  /** Moving-average window (frames) for smoothing landmark positions. 5 frames = 0.33 s at 15 fps. */
  smoothWindow: 5,
  /** A rep starts when the hip drops more than this many thigh-lengths below standing… */
  repEnterDrop: 0.5,
  /** …and ends when the hip rises back within this many thigh-lengths of standing. */
  repExitDrop: 0.2,
  /** Thigh length changing by more than this ratio between consecutive frames means a camera cut or zoom. */
  cutScaleRatio: 1.25,
  /** This many consecutive frames without a usable pose also splits the video into shots. */
  cutGapFrames: 3,
  /** Shots shorter than this (seconds) are ignored. */
  minShotSeconds: 1,
  /**
   * In a true side view the left and right hips overlap. Separation above this many
   * thigh-lengths in the lower half of a rep means the camera is too far from side-on.
   * Set halfway between the only two calibration videos: true side view 0.15, ~45° view 0.33.
   * Two videos is a weak calibration; see BUILD_LOG.
   */
  maxHipSeparation: 0.25,
  /** Warn when more than this fraction of frames cannot be used. */
  maxUnusableFraction: 0.2,
  /** Bar measurements need the plate tracked in at least this fraction of the rep's frames. */
  minBarTrackedFraction: 0.8,
  /** Early ascent = the first frame after the bottom where the hip has risen this fraction of its drop. */
  earlyAscentFraction: 0.25,
} as const;

export interface Px { x: number; y: number }

export type Quality = "observed" | "estimated";

export interface DepthMeasurement {
  /** (hip y − knee y) / thigh length at the bottom frame. Positive = hip centre below knee centre. */
  margin: number;
  /** 2σ landmark jitter for this measurement, in thigh lengths. */
  noise: number;
  quality: Quality;
  hip: Px;
  knee: Px;
}

export interface BarMeasurement {
  quality: Quality;
  /** Fraction of the rep's frames in which the plate was tracked. */
  trackedFraction: number;
  /** Plate centre at the bottom frame. */
  atBottom: Px | null;
  /** (bar x − midfoot x) / foot length at the bottom; positive = bar towards the toes. */
  midfootOffset: number | null;
  /** Horizontal travel of the bar during the rep (max − min x) / foot length. */
  horizontalRange: number | null;
  /** Back angle = angle of the hip→bar line above horizontal (90° = upright). The bar sits on the upper back. */
  backAngleBottomDeg: number | null;
  backAngleEarlyAscentDeg: number | null;
  /** Early-ascent angle minus bottom angle; positive = torso became more upright (chest rose first). */
  backAngleChangeDeg: number | null;
  earlyAscentFrame: number | null;
  /** Bar path through the rep (tracked frames only), for drawing. */
  path: Px[];
  problems: string[];
}

export interface RepMeasurement {
  rep: number;
  shot: number;
  startFrame: number;
  bottomFrame: number;
  endFrame: number;
  startSec: number;
  bottomSec: number;
  endSec: number;
  /** Hip drop at the bottom, in thigh lengths below standing. */
  hipDrop: number;
  /** Knee angle (hip–knee–ankle) at the bottom, degrees. 180 = straight leg. */
  kneeAngleDeg: number;
  depth: DepthMeasurement;
  /** Median left–right hip separation in the lower half of the rep, in thigh lengths. */
  hipSeparation: number;
  /** Midfoot (halfway between heel and toe) at the bottom frame, for the bar-over-midfoot rule. */
  midfoot: Px;
  footLength: number;
  /** Bar-based measurements; null when the bar was not marked. */
  bar: BarMeasurement | null;
  /** Reasons this rep cannot be assessed at all; empty when it can. */
  problems: string[];
}

export interface Shot {
  index: number;
  startFrame: number;
  endFrame: number;
  thighLength: number;
  standingHipY: number;
  problems: string[];
}

export interface Measurements {
  fps: number;
  durationSec: number;
  side: Side;
  frameWidth: number;
  frameHeight: number;
  usableFrames: number;
  totalFrames: number;
  shots: Shot[];
  reps: RepMeasurement[];
  /** Problems that affect the whole video. */
  problems: string[];
  params: typeof PARAMS;
}

const KEY_POINTS = ["hip", "knee", "ankle", "heel", "toe"] as const;

interface FramePts {
  index: number;
  timeSec: number;
  hip: Px; knee: Px; ankle: Px; heel: Px; toe: Px; otherHip: Px;
  thigh: number;
}

/** Returns the frame's key points in pixels, or null if any key point is missing, uncertain or off-screen. */
function usablePoints(frame: PoseFrame, side: Side, w: number, h: number): FramePts | null {
  const lms = frame.landmarks;
  if (!lms) return null;
  const ids = SIDE_INDICES[side];
  for (const k of KEY_POINTS) {
    const p = lms[ids[k]];
    if (p.visibility < PARAMS.minVisibility || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return null;
  }
  const px = (i: number): Px => ({ x: lms[i].x * w, y: lms[i].y * h });
  const otherIds = SIDE_INDICES[side === "left" ? "right" : "left"];
  const hip = px(ids.hip);
  const knee = px(ids.knee);
  return {
    index: frame.index, timeSec: frame.timeSec,
    hip, knee, ankle: px(ids.ankle), heel: px(ids.heel), toe: px(ids.toe), otherHip: px(otherIds.hip),
    thigh: dist(hip, knee),
  };
}

export function dist(a: Px, b: Px): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function median(values: number[]): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function percentile(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))];
}

/** Centred moving average. */
export function smooth(values: number[], window: number): number[] {
  const half = window >> 1;
  return values.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(values.length - 1, i + half); j++) {
      sum += values[j];
      n++;
    }
    return sum / n;
  });
}

/** Angle ABC in degrees. */
export function angleDeg(a: Px, b: Px, c: Px): number {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Splits usable frames into shots at gaps and at sudden scale changes (camera cuts or zooms). */
function splitShots(frames: (FramePts | null)[]): FramePts[][] {
  const shots: FramePts[][] = [];
  let current: FramePts[] = [];
  let gap = 0;
  for (const f of frames) {
    if (!f) {
      gap++;
      if (gap >= PARAMS.cutGapFrames && current.length) {
        shots.push(current);
        current = [];
      }
      continue;
    }
    gap = 0;
    const prev = current[current.length - 1];
    if (prev) {
      const ratio = f.thigh / prev.thigh;
      if (ratio > PARAMS.cutScaleRatio || ratio < 1 / PARAMS.cutScaleRatio) {
        shots.push(current);
        current = [];
      }
    }
    current.push(f);
  }
  if (current.length) shots.push(current);
  return shots;
}

/** 2σ of the difference between raw and smoothed values: how much the landmark jitters frame to frame. */
function jitter2Sigma(raw: number[], smoothed: number[]): number {
  const d = raw.map((v, i) => v - smoothed[i]);
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  const variance = d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length;
  return 2 * Math.sqrt(variance);
}

export function measure(track: PoseTrack, side: Side, bar?: (BarPoint | null)[]): Measurements {
  const { width: w, height: h, fps } = track;
  const pts = track.frames.map((f) => usablePoints(f, side, w, h));
  const usableFrames = pts.filter(Boolean).length;
  const problems: string[] = [];
  const unusableFraction = 1 - usableFrames / track.frames.length;
  if (unusableFraction > 0.5) {
    problems.push("The hips, knees, ankles or feet are hidden or out of frame in most of the video.");
  } else if (unusableFraction > PARAMS.maxUnusableFraction) {
    const seconds = Math.round((track.frames.length - usableFrames) / fps);
    problems.push(
      `About ${seconds} s of the video could not be used because the hips, knees, ankles or feet were hidden or out of frame. Reps in those parts were not analysed.`,
    );
  }

  const shots: Shot[] = [];
  const reps: RepMeasurement[] = [];

  for (const shotFrames of splitShots(pts)) {
    const shotIndex = shots.length;
    const thighLength = median(shotFrames.map((f) => f.thigh));
    const shot: Shot = {
      index: shotIndex,
      startFrame: shotFrames[0].index,
      endFrame: shotFrames[shotFrames.length - 1].index,
      thighLength,
      standingHipY: NaN,
      problems: [],
    };
    shots.push(shot);
    if (shotFrames.length < PARAMS.minShotSeconds * fps) {
      shot.problems.push("Shot too short to analyse.");
      continue;
    }

    const hipYRaw = shotFrames.map((f) => f.hip.y);
    const kneeYRaw = shotFrames.map((f) => f.knee.y);
    const hipY = smooth(hipYRaw, PARAMS.smoothWindow);
    const kneeY = smooth(kneeYRaw, PARAMS.smoothWindow);
    // Standing height: the highest hip positions in the shot (y grows downward, so a low percentile).
    const standingHipY = percentile(hipY, 5);
    shot.standingHipY = standingHipY;
    const depthNoise = Math.hypot(jitter2Sigma(hipYRaw, hipY), jitter2Sigma(kneeYRaw, kneeY)) / thighLength;

    // Find reps with hysteresis on the hip drop, measured in thigh lengths.
    const drop = hipY.map((y) => (y - standingHipY) / thighLength);
    let i = 0;
    while (i < drop.length) {
      if (drop[i] < PARAMS.repEnterDrop) { i++; continue; }
      let start = i;
      while (start > 0 && drop[start - 1] > PARAMS.repExitDrop) start--;
      let end = i;
      while (end < drop.length - 1 && drop[end + 1] > PARAMS.repExitDrop) end++;
      let bottom = start;
      for (let j = start; j <= end; j++) if (drop[j] > drop[bottom]) bottom = j;

      const repProblems: string[] = [];
      if (start === 0) repProblems.push("The rep was already under way when the shot started.");
      if (end === drop.length - 1 && drop[end] > PARAMS.repExitDrop) repProblems.push("The shot ends before the lifter stands up.");
      // Frames missing inside the rep (gaps shorter than a cut) reduce confidence.
      const expected = shotFrames[end].index - shotFrames[start].index + 1;
      if (end - start + 1 < expected * 0.8) repProblems.push("Tracking dropped out for part of this rep.");

      const lower = shotFrames.slice(start, end + 1).filter((_, k) => drop[start + k] > drop[bottom] / 2);
      const hipSeparation = median(lower.map((f) => Math.abs(f.hip.x - f.otherHip.x) / thighLength));
      if (hipSeparation > PARAMS.maxHipSeparation) {
        repProblems.push("The camera is not side-on for this rep, so angles and depth would be distorted.");
      }

      const b = shotFrames[bottom];
      const hipX = smooth(shotFrames.map((f) => f.hip.x), PARAMS.smoothWindow);
      const hipAtBottom = { x: hipX[bottom], y: hipY[bottom] };
      const kneeAtBottom = { x: smooth(shotFrames.map((f) => f.knee.x), PARAMS.smoothWindow)[bottom], y: kneeY[bottom] };
      const footLength = dist(b.heel, b.toe);
      const midfoot = { x: (b.heel.x + b.toe.x) / 2, y: (b.heel.y + b.toe.y) / 2 };
      const barMeasurement = bar
        ? measureBar(bar, shotFrames, start, bottom, end, drop, hipX, hipY, midfoot, footLength, Math.sign(b.toe.x - b.heel.x) || 1)
        : null;
      reps.push({
        rep: reps.length + 1,
        shot: shotIndex,
        startFrame: shotFrames[start].index,
        bottomFrame: b.index,
        endFrame: shotFrames[end].index,
        startSec: shotFrames[start].timeSec,
        bottomSec: b.timeSec,
        endSec: shotFrames[end].timeSec,
        hipDrop: drop[bottom],
        kneeAngleDeg: angleDeg(b.hip, b.knee, b.ankle),
        depth: {
          margin: (hipAtBottom.y - kneeAtBottom.y) / thighLength,
          noise: depthNoise,
          quality: "estimated",
          hip: hipAtBottom,
          knee: kneeAtBottom,
        },
        hipSeparation,
        midfoot,
        footLength,
        bar: barMeasurement,
        problems: repProblems,
      });
      i = end + 1;
    }
  }

  if (!reps.length && !problems.length) {
    problems.push("No squat repetitions were found. The hips never dropped far enough below standing height.");
  }
  if (shots.filter((s) => !s.problems.length).length > 1) {
    problems.push("The video contains camera cuts or zooms; each shot was analysed separately.");
  }

  return {
    fps,
    durationSec: track.frames.length / fps,
    side,
    frameWidth: w,
    frameHeight: h,
    usableFrames,
    totalFrames: track.frames.length,
    shots,
    reps,
    problems,
    params: PARAMS,
  };
}

/** Bar position at shot-frame k, or at a neighbouring frame if k itself was not tracked. */
function barNear(bar: (BarPoint | null)[], frames: FramePts[], k: number): BarPoint | null {
  for (const d of [0, -1, 1]) {
    const f = frames[k + d];
    if (f && bar[f.index]) return bar[f.index];
  }
  return null;
}

function backAngle(hip: Px, barPt: Px): number {
  // Image y grows downward, so "above the hip" is hip.y − bar.y.
  return (Math.atan2(hip.y - barPt.y, Math.abs(barPt.x - hip.x)) * 180) / Math.PI;
}

function measureBar(
  bar: (BarPoint | null)[],
  frames: FramePts[],
  start: number,
  bottom: number,
  end: number,
  drop: number[],
  hipX: number[],
  hipY: number[],
  midfoot: Px,
  footLength: number,
  facing: number,
): BarMeasurement {
  const repFrames = frames.slice(start, end + 1);
  const tracked = repFrames.map((f) => bar[f.index]).filter((p): p is BarPoint => p !== null);
  const trackedFraction = tracked.length / repFrames.length;
  const problems: string[] = [];
  const result: BarMeasurement = {
    quality: "estimated",
    trackedFraction,
    atBottom: null,
    midfootOffset: null,
    horizontalRange: null,
    backAngleBottomDeg: null,
    backAngleEarlyAscentDeg: null,
    backAngleChangeDeg: null,
    earlyAscentFrame: null,
    path: tracked.map((p) => ({ x: p.x, y: p.y })),
    problems,
  };
  if (trackedFraction < PARAMS.minBarTrackedFraction) {
    problems.push(`The bar was tracked in only ${Math.round(trackedFraction * 100)}% of this rep's frames.`);
    return result;
  }

  const atBottom = barNear(bar, frames, bottom);
  if (atBottom) {
    result.atBottom = { x: atBottom.x, y: atBottom.y };
    result.midfootOffset = ((atBottom.x - midfoot.x) * facing) / footLength;
    result.backAngleBottomDeg = backAngle({ x: hipX[bottom], y: hipY[bottom] }, atBottom);
  } else {
    problems.push("The bar was not tracked at the bottom of this rep.");
  }
  const xs = tracked.map((p) => p.x);
  result.horizontalRange = (Math.max(...xs) - Math.min(...xs)) / footLength;

  let k = bottom + 1;
  while (k <= end && drop[k] > drop[bottom] * (1 - PARAMS.earlyAscentFraction)) k++;
  const early = k <= end ? barNear(bar, frames, k) : null;
  if (early && result.backAngleBottomDeg !== null) {
    result.earlyAscentFrame = frames[k].index;
    result.backAngleEarlyAscentDeg = backAngle({ x: hipX[k], y: hipY[k] }, early);
    result.backAngleChangeDeg = result.backAngleEarlyAscentDeg - result.backAngleBottomDeg;
  } else {
    problems.push("The bar was not tracked early in the ascent, so hip drive cannot be measured.");
  }
  return result;
}
