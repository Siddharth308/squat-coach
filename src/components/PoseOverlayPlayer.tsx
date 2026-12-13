import { useEffect, useRef } from "react";
import type { BarPoint } from "../analysis/barTracker";
import type { Measurements, RepMeasurement } from "../analysis/measure";
import type { PoseTrack } from "../pose/runPose";
import type { Side } from "../pose/side";
import { drawSkeleton } from "../pose/drawSkeleton";
import { depthWords } from "../analysis/describe";

export interface SeekRequest {
  timeSec: number;
  /** Changes on every request so that seeking to the same time twice still works. */
  nonce: number;
}

interface Props {
  videoUrl: string;
  track: PoseTrack;
  side: Side;
  measurements: Measurements;
  /** Tracked plate centre per frame (video pixels), or null when the bar was not marked. */
  bar: (BarPoint | null)[] | null;
  seek: SeekRequest | null;
}

const COLORS = { depth: "#e879f9", bar: "#facc15", midfoot: "#4ade80" };

/** Plays the original video with the pose skeleton and rep markers drawn on a canvas, synchronised to playback. */
export function PoseOverlayPlayer({ videoUrl, track, side, measurements, bar, seek }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !seek) return;
    video.pause();
    video.currentTime = seek.timeSec;
    // The rep list sits below the video; bring the evidence into view. Instant, not smooth:
    // in Chromium, setting currentTime cancels a smooth scroll started in the same tick.
    video.parentElement?.scrollIntoView({ block: "start" });
  }, [seek]);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(rect.width * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      // Nearest analysed frame to the current playback time.
      const idx = Math.min(track.frames.length - 1, Math.round(video.currentTime * track.fps));
      const lms = track.frames[idx]?.landmarks;
      if (lms) drawSkeleton(ctx, lms, side, rect.width, rect.height);
      const sx = rect.width / track.width;
      const sy = rect.height / track.height;

      const rep = measurements.reps.find((r) => idx >= r.startFrame && idx <= r.endFrame);
      if (bar) drawBar(ctx, bar, idx, rep, sx, sy);
      if (rep) {
        drawRepLabel(ctx, rep);
        if (Math.abs(idx - rep.bottomFrame) <= 1) {
          drawDepthMarker(ctx, rep, sx, sy);
          drawMidfootLine(ctx, rep, sx, sy);
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [track, side, measurements, bar]);

  return (
    // Width is derived from the 70vh height cap so the box always keeps the video's aspect ratio.
    // If the box and the video differ, the video letterboxes but the canvas stretches, and the
    // skeleton no longer lines up with the body.
    <div
      className="player"
      style={{
        aspectRatio: `${track.width} / ${track.height}`,
        width: `min(100%, calc(70vh * ${track.width / track.height}))`,
      }}
    >
      <video ref={videoRef} src={videoUrl} controls playsInline muted />
      <canvas ref={canvasRef} />
    </div>
  );
}

/**
 * The bar path so far: faint for the whole video up to now, bright for the current rep.
 * Untracked frames break the line instead of being joined across the gap.
 */
function drawBar(ctx: CanvasRenderingContext2D, bar: (BarPoint | null)[], idx: number, rep: RepMeasurement | undefined, sx: number, sy: number) {
  const segment = (from: number, to: number, style: string, width: number) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    let pen = false;
    for (let f = from; f <= to; f++) {
      const p = bar[f];
      if (!p) { pen = false; continue; }
      if (pen) ctx.lineTo(p.x * sx, p.y * sy);
      else ctx.moveTo(p.x * sx, p.y * sy);
      pen = true;
    }
    ctx.stroke();
  };
  segment(0, idx, "rgba(250, 204, 21, 0.35)", 2);
  if (rep) segment(rep.startFrame, Math.min(idx, rep.endFrame), COLORS.bar, 3);
  const now = bar[idx];
  if (now) {
    ctx.fillStyle = COLORS.bar;
    ctx.beginPath();
    ctx.arc(now.x * sx, now.y * sy, 6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.font = "600 12px system-ui";
    ctx.fillStyle = COLORS.bar;
    ctx.fillText("Bar not tracked in this frame", 8, ctx.canvas.clientHeight - 12);
  }
}

/** A vertical line up from the midfoot at the bottom of the rep: the bar should sit on it. */
function drawMidfootLine(ctx: CanvasRenderingContext2D, rep: RepMeasurement, sx: number, sy: number) {
  const x = rep.midfoot.x * sx;
  const top = rep.bar?.atBottom ? Math.min(rep.bar.atBottom.y * sy - 30, rep.midfoot.y * sy) : 0;
  ctx.strokeStyle = COLORS.midfoot;
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x, rep.midfoot.y * sy);
  ctx.lineTo(x, Math.max(0, top));
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawRepLabel(ctx: CanvasRenderingContext2D, rep: RepMeasurement) {
  const text = `Rep ${rep.rep}`;
  ctx.font = "600 14px system-ui";
  const w = ctx.measureText(text).width + 16;
  ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
  ctx.fillRect(8, 8, w, 24);
  ctx.fillStyle = "#f8fafc";
  ctx.fillText(text, 16, 25);
}

/** At the bottom frame: a line through the knee centre and a marker on the hip centre, so the depth evidence is visible. */
function drawDepthMarker(ctx: CanvasRenderingContext2D, rep: RepMeasurement, sx: number, sy: number) {
  const { hip, knee } = rep.depth;
  const kx = knee.x * sx;
  const ky = knee.y * sy;
  const hx = hip.x * sx;
  const hy = hip.y * sy;
  ctx.strokeStyle = COLORS.depth;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(Math.min(hx, kx) - 40, ky);
  ctx.lineTo(Math.max(hx, kx) + 40, ky);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(hx, hy, 7, 0, Math.PI * 2);
  ctx.stroke();

  const label = `Bottom · hip ${depthWords(rep.depth.margin, rep.depth.noise)} knee line (estimate)`;
  // Shrink the text until it fits small players.
  let size = 13;
  ctx.font = `600 ${size}px system-ui`;
  while (size > 8 && ctx.measureText(label).width + 14 > ctx.canvas.clientWidth - 8) {
    size--;
    ctx.font = `600 ${size}px system-ui`;
  }
  const w = ctx.measureText(label).width + 14;
  const lx = Math.max(4, Math.min(hx - w / 2, ctx.canvas.clientWidth - w - 4));
  const ly = Math.max(40, Math.min(hy, ky) - 44);
  ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
  ctx.fillRect(lx, ly, w, size + 9);
  ctx.fillStyle = COLORS.depth;
  ctx.fillText(label, lx + 7, ly + size + 3);
}
