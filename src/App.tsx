import { useEffect, useRef, useState } from "react";
import { trackBar, type BarPoint } from "./analysis/barTracker";
import { measure, type Measurements, type Px } from "./analysis/measure";
import { BarMarker } from "./components/BarMarker";
import { PoseOverlayPlayer, type SeekRequest } from "./components/PoseOverlayPlayer";
import { RepList } from "./components/RepList";
import { AssessmentView } from "./components/AssessmentView";
import { UPLOAD_LIMITS, UploadError, validateVideo, type VideoMeta } from "./lib/videoValidation";
import { getLandmarker, runPose, type GrayFrames, type PoseTrack } from "./pose/runPose";
import { pickCameraSide, SIDE_INDICES, type Side } from "./pose/side";
import "./App.css";

/** Everything produced by the pose pass, shared by the bar-marking and results stages. */
interface Analysis {
  fileName: string;
  video: VideoMeta;
  track: PoseTrack;
  gray: GrayFrames;
  side: Side;
  meanVisibility: number;
  seconds: number;
  /** Measurements without the bar, used to choose the frame for marking it. */
  base: Measurements;
}

/** Suggested test clip. Linked, not hosted: the footage belongs to its creator. */
const SAMPLE_VIDEO = {
  url: "https://www.youtube.com/shorts/TRvg083BrXY",
  title: "Back Squat (side view)",
  credit: "FostaFit",
};

type Stage =
  | { kind: "idle" }
  | { kind: "checking"; fileName: string }
  | { kind: "loadingModel"; fileName: string }
  | { kind: "tracking"; fileName: string; progress: number }
  | { kind: "markBar"; analysis: Analysis }
  | { kind: "done"; analysis: Analysis; measurements: Measurements; bar: (BarPoint | null)[] | null }
  | { kind: "error"; message: string };

export default function App() {
  const [stage, setStage] = useState<Stage>({ kind: "idle" });

  // The pose model is ~30 MB; start downloading it while the user picks a video.
  useEffect(() => {
    getLandmarker().catch(() => {
      /* retried when the user uploads */
    });
  }, []);
  const [seek, setSeek] = useState<SeekRequest | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    const fileName = file.name;
    let video: VideoMeta | null = null;
    try {
      setStage({ kind: "checking", fileName });
      video = await validateVideo(file);

      setStage({ kind: "loadingModel", fileName });
      const started = performance.now();
      const { track, gray } = await runPose(
        video.url,
        (progress) => setStage({ kind: "tracking", fileName, progress }),
        abort.signal,
      );
      const detected = track.frames.filter((f) => f.landmarks).length;
      if (detected < track.frames.length * 0.3) {
        throw new UploadError(
          "We could not find a person in most of this video. Make sure the whole body, from head to feet, is in frame.",
        );
      }
      const { side, meanVisibility } = pickCameraSide(track);
      const base = measure(track, side);
      const analysis: Analysis = {
        fileName, video, track, gray, side, meanVisibility, base,
        seconds: (performance.now() - started) / 1000,
      };
      // With no reps there is nothing to measure the bar against.
      if (base.reps.length) setStage({ kind: "markBar", analysis });
      else finish(analysis, null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (video) URL.revokeObjectURL(video.url);
      const message =
        err instanceof UploadError
          ? err.message
          : `Something went wrong while analysing the video: ${(err as Error).message}`;
      setStage({ kind: "error", message });
    }
  }

  function finish(analysis: Analysis, bar: (BarPoint | null)[] | null) {
    const measurements = bar ? measure(analysis.track, analysis.side, bar) : analysis.base;
    // Dev only: lets evidence scripts read the latest result from the console.
    if (import.meta.env.DEV) {
      Object.assign(window, { __lastRun: { track: analysis.track, side: analysis.side, videoUrl: analysis.video.url, measurements, bar, gray: analysis.gray } });
    }
    setStage({ kind: "done", analysis, measurements, bar });
  }

  function reset() {
    abortRef.current?.abort();
    if (stage.kind === "done" || stage.kind === "markBar") URL.revokeObjectURL(stage.analysis.video.url);
    setStage({ kind: "idle" });
  }

  const busy = stage.kind === "checking" || stage.kind === "loadingModel" || stage.kind === "tracking";

  return (
    <main className="app">
      <header>
        <h1>Squat Check</h1>
        <p className="tagline">Upload a side-view video of your barbell squats and get feedback on each rep, with evidence.</p>
      </header>

      {(stage.kind === "idle" || stage.kind === "error") && (
        <section className="card upload">
          {stage.kind === "error" && <div className="alert" role="alert">{stage.message}</div>}
          <label
            className="dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files[0];
              if (file) handleFile(file);
            }}
          >
            <input
              ref={inputRef}
              type="file"
              accept={UPLOAD_LIMITS.acceptAttr}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.target.value = "";
              }}
            />
            <strong>Choose a video</strong> or drop it here
          </label>
          <div className="requirements">
            <h2>Before you upload</h2>
            <ul>
              <li><b>Formats:</b> MP4, WebM or MOV (H.264). Up to 100 MB.</li>
              <li><b>Length:</b> 2 to 60 seconds. One set; multiple reps are fine.</li>
              <li><b>Camera:</b> side view, at about hip height, with the camera still.</li>
              <li><b>Framing:</b> the whole body and both ends of the bar in frame for every rep.</li>
              <li><b>Privacy:</b> the video is analysed in your browser and is never uploaded. Only the measured numbers (angles, distances, times) are sent to the server to write the feedback.</li>
            </ul>
          </div>
          <div className="sample">
            <h2>Need a video to try?</h2>
            <p>
              This side-view back squat works well:{" "}
              <a href={SAMPLE_VIDEO.url} target="_blank" rel="noopener noreferrer">{SAMPLE_VIDEO.title}</a>{" "}
              ({SAMPLE_VIDEO.credit}, YouTube, about 8 seconds). Save it to your device as an MP4, then choose it above.
              The video belongs to its creator; this app does not host a copy.
            </p>
          </div>
        </section>
      )}

      {busy && (
        <section className="card status" aria-live="polite">
          <p className="file">{stage.fileName}</p>
          <ol className="steps">
            <li className={stage.kind === "checking" ? "active" : "complete"}>Checking the video</li>
            <li className={stage.kind === "loadingModel" ? "active" : stage.kind === "tracking" ? "complete" : ""}>
              Loading the body-tracking model
            </li>
            <li className={stage.kind === "tracking" ? "active" : ""}>
              Tracking hips, knees, ankles and shoulders
              {stage.kind === "tracking" && ` (${Math.round(stage.progress * 100)}%)`}
            </li>
          </ol>
          {stage.kind === "tracking" && (
            <progress value={stage.progress} max={1} aria-label="Tracking progress" />
          )}
          <button className="secondary" onClick={reset}>Cancel</button>
        </section>
      )}

      {stage.kind === "markBar" && <BarMarkStep analysis={stage.analysis} onDone={finish} />}

      {stage.kind === "done" && (
        <section className="card results">
          <PoseOverlayPlayer
            videoUrl={stage.analysis.video.url}
            track={stage.analysis.track}
            side={stage.analysis.side}
            measurements={stage.measurements}
            bar={stage.bar}
            seek={seek}
          />
          <div className="legend">
            <span><i className="dot sure" /> Tracked point</span>
            <span><i className="dot unsure" /> Uncertain point (low visibility)</span>
            <span><i className="line depth" /> Knee line at the bottom of a rep</span>
            {stage.bar && <span><i className="line bar" /> Bar path (tracked plate centre)</span>}
            {stage.bar && <span><i className="line midfoot" /> Midfoot at the bottom of a rep</span>}
          </div>
          <AssessmentView
            measurements={stage.measurements}
            onShowFrame={(timeSec) => setSeek({ timeSec, nonce: Date.now() })}
          />
          <h2 className="section-title">Measurements</h2>
          <RepList
            measurements={stage.measurements}
            onShowFrame={(timeSec) => setSeek({ timeSec, nonce: Date.now() })}
          />
          <dl className="facts">
            <div><dt>Side facing camera</dt><dd>{stage.analysis.side}</dd></div>
            <div><dt>Mean landmark visibility</dt><dd>{stage.analysis.meanVisibility.toFixed(2)}</dd></div>
            <div><dt>Frames analysed</dt><dd>{stage.analysis.track.frames.length} at {stage.analysis.track.fps} fps</dd></div>
            <div><dt>Processing time</dt><dd>{stage.analysis.seconds.toFixed(1)} s</dd></div>
          </dl>
          <div className="actions">
            <button onClick={reset}>Analyse another video</button>
            {stage.analysis.base.reps.length > 0 && (
              <button className="secondary" onClick={() => setStage({ kind: "markBar", analysis: stage.analysis })}>
                Re-mark the bar
              </button>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

/** Picks the frame and starting guess for marking the plate, then runs the tracker. */
function BarMarkStep({ analysis, onDone }: { analysis: Analysis; onDone: (a: Analysis, bar: (BarPoint | null)[] | null) => void }) {
  const { track, base, side, video, gray } = analysis;
  const firstRep = base.reps[0];
  const shot = base.shots[firstRep.shot];
  // Mark the plate while the lifter stands at the start of the shot: it is fully visible and not moving.
  const frameIndex = shot.startFrame;
  const lms = track.frames[frameIndex].landmarks;
  // Best guess: the bar sits on the upper back, near the shoulder landmark on the camera side.
  const shoulder = lms?.[SIDE_INDICES[side].shoulder];
  const centre: Px = shoulder
    ? { x: shoulder.x * track.width, y: shoulder.y * track.height }
    : { x: track.width / 2, y: track.height / 3 };
  // A 45 cm plate is about 1.2 thigh lengths across; start with that and let the user adjust.
  const radius = Math.round(shot.thighLength * 0.6);

  return (
    <BarMarker
      videoUrl={video.url}
      timeSec={track.frames[frameIndex].timeSec}
      videoWidth={track.width}
      videoHeight={track.height}
      suggestion={{ centre, radius }}
      radiusRange={[Math.round(shot.thighLength * 0.2), Math.round(shot.thighLength * 1.2)]}
      onConfirm={(c, r) => onDone(analysis, trackBar(gray, frameIndex, c, r))}
      onSkip={() => onDone(analysis, null)}
    />
  );
}
