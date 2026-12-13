import { useEffect, useRef, useState } from "react";
import type { Px } from "../analysis/measure";

interface Props {
  videoUrl: string;
  timeSec: number;
  videoWidth: number;
  videoHeight: number;
  /** Starting guess for the plate centre and radius, in video pixels. */
  suggestion: { centre: Px; radius: number };
  /** Plate radius range the slider allows, in video pixels. */
  radiusRange: [number, number];
  onConfirm: (centre: Px, radius: number) => void;
  onSkip: () => void;
}

/**
 * Manual step: the user marks the plate (the end of the bar) on one frame.
 * Automatic plate detection was out of scope for the time box; this step is disclosed in the build note.
 */
export function BarMarker({ videoUrl, timeSec, videoWidth, videoHeight, suggestion, radiusRange, onConfirm, onSkip }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState<HTMLCanvasElement | null>(null);
  const [centre, setCentre] = useState<Px>(suggestion.centre);
  const [radius, setRadius] = useState(suggestion.radius);

  // Grab the frame once.
  useEffect(() => {
    let cancelled = false;
    const video = document.createElement("video");
    video.muted = true;
    video.src = videoUrl;
    video.addEventListener("loadeddata", () => { video.currentTime = timeSec; }, { once: true });
    video.addEventListener("seeked", () => {
      if (cancelled) return;
      const c = document.createElement("canvas");
      c.width = videoWidth;
      c.height = videoHeight;
      c.getContext("2d")!.drawImage(video, 0, 0, videoWidth, videoHeight);
      setFrame(c);
    }, { once: true });
    return () => { cancelled = true; };
  }, [videoUrl, timeSec, videoWidth, videoHeight]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frame) return;
    canvas.width = videoWidth;
    canvas.height = videoHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(frame, 0, 0);
    const lw = Math.max(2, videoWidth / 200);
    ctx.lineWidth = lw;
    ctx.strokeStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(centre.x - lw * 4, centre.y);
    ctx.lineTo(centre.x + lw * 4, centre.y);
    ctx.moveTo(centre.x, centre.y - lw * 4);
    ctx.lineTo(centre.x, centre.y + lw * 4);
    ctx.stroke();
  }, [frame, centre, radius, videoWidth, videoHeight]);

  function handleClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    setCentre({
      x: ((e.clientX - rect.left) / rect.width) * videoWidth,
      y: ((e.clientY - rect.top) / rect.height) * videoHeight,
    });
  }

  return (
    <section className="card marker">
      <div>
        <h2>Mark the end of the bar</h2>
        <p className="hint">
          Click the centre of the round weight plate, then resize the yellow circle so it matches the
          plate's edge. Use the middle of the disc, not the tip of the bar sticking out towards the
          camera: the two can look several centimetres apart. We follow this plate through the video
          to draw the bar path. If no plate is visible, skip this step: bar-based checks will then
          show as "cannot assess".
        </p>
      </div>
      <div className="marker-frame" style={{ aspectRatio: `${videoWidth} / ${videoHeight}`, width: `min(100%, calc(60vh * ${videoWidth / videoHeight}))` }}>
        {frame ? <canvas ref={canvasRef} onClick={handleClick} /> : <p className="hint">Loading frame…</p>}
      </div>
      <label className="slider">
        Plate size
        <input
          type="range"
          min={radiusRange[0]}
          max={radiusRange[1]}
          step={1}
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
        />
      </label>
      <div className="actions">
        <button onClick={() => onConfirm(centre, radius)} disabled={!frame}>Track the bar</button>
        <button className="secondary" onClick={onSkip}>Skip: no bar end visible</button>
      </div>
    </section>
  );
}
