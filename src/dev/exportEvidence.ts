// Dev-only helpers, called from the browser console, that export evidence to docs/evidence/.
import type { PoseTrack } from "../pose/runPose";
import { drawSkeleton } from "../pose/drawSkeleton";
import type { Side } from "../pose/side";

interface LastRun {
  track: PoseTrack; side: Side; videoUrl: string;
  bar?: ({ x: number; y: number } | null)[] | null;
  measurements?: { reps: { startFrame: number; endFrame: number; bottomFrame: number; midfoot: { x: number; y: number } }[] };
}

async function save(name: string, body: Blob | string) {
  const res = await fetch(`/__evidence?name=${encodeURIComponent(name)}`, { method: "POST", body });
  if (!res.ok) throw new Error(`save failed: ${res.status}`);
}

function seek(video: HTMLVideoElement, t: number) {
  return new Promise<void>((resolve) => {
    video.addEventListener("seeked", () => resolve(), { once: true });
    video.currentTime = t;
  });
}

/** Saves the raw pose track as JSON. */
export async function exportTrack(prefix: string) {
  const run = (window as unknown as { __lastRun: LastRun }).__lastRun;
  await save(`${prefix}-track.json`, JSON.stringify({ side: run.side, ...run.track }));
}

/** Draws the given analysed frames (video + skeleton + frame label) into one contact-sheet JPEG. */
export async function exportContactSheet(prefix: string, frameIndices: number[], tileWidth = 240) {
  const run = (window as unknown as { __lastRun: LastRun }).__lastRun;
  const { track, side } = run;
  const video = document.createElement("video");
  video.muted = true;
  video.src = run.videoUrl;
  await new Promise((r) => (video.onloadeddata = r));

  const tileH = Math.round((tileWidth * track.height) / track.width);
  const cols = Math.min(frameIndices.length, 6);
  const rows = Math.ceil(frameIndices.length / cols);
  const sheet = document.createElement("canvas");
  sheet.width = cols * tileWidth;
  sheet.height = rows * tileH;
  const ctx = sheet.getContext("2d")!;

  for (const [n, idx] of frameIndices.entries()) {
    const frame = track.frames[idx];
    await seek(video, frame.timeSec);
    const x = (n % cols) * tileWidth;
    const y = Math.floor(n / cols) * tileH;
    ctx.save();
    ctx.translate(x, y);
    ctx.drawImage(video, 0, 0, tileWidth, tileH);
    if (frame.landmarks) drawSkeleton(ctx, frame.landmarks, side, tileWidth, tileH);
    const k = tileWidth / track.width;
    // Bar path of the current rep up to this frame, and the plate centre now.
    const rep = run.measurements?.reps.find((r) => idx >= r.startFrame && idx <= r.endFrame);
    if (run.bar) {
      if (rep) {
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2;
        ctx.beginPath();
        let pen = false;
        for (let f = rep.startFrame; f <= idx; f++) {
          const p = run.bar[f];
          if (!p) { pen = false; continue; }
          if (pen) ctx.lineTo(p.x * k, p.y * k); else ctx.moveTo(p.x * k, p.y * k);
          pen = true;
        }
        ctx.stroke();
      }
      const p = run.bar[idx];
      if (p) {
        ctx.fillStyle = "#facc15";
        ctx.beginPath();
        ctx.arc(p.x * k, p.y * k, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (rep && idx === rep.bottomFrame) {
      ctx.strokeStyle = "#4ade80";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(rep.midfoot.x * k, rep.midfoot.y * k);
      ctx.lineTo(rep.midfoot.x * k, 0);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillRect(0, 0, tileWidth, 20);
    ctx.fillStyle = "#fff";
    ctx.font = "12px system-ui";
    ctx.fillText(`frame ${idx} · ${frame.timeSec.toFixed(2)} s`, 6, 14);
    ctx.restore();
  }
  const blob = await new Promise<Blob>((r) => sheet.toBlob((b) => r(b!), "image/jpeg", 0.85));
  await save(`${prefix}-frames.jpg`, blob);
}
