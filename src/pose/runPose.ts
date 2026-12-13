import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";

/** One landmark in normalised image coordinates (0..1; y grows downward). */
export interface Point {
  x: number;
  y: number;
  visibility: number;
}

export interface PoseFrame {
  index: number;
  timeSec: number;
  /** 33 MediaPipe landmarks, or null when no person was detected in this frame. */
  landmarks: Point[] | null;
}

export interface PoseTrack {
  fps: number;
  width: number;
  height: number;
  frames: PoseFrame[];
}

/** Small grayscale copies of every analysed frame, kept in memory for bar tracking. */
export interface GrayFrames {
  width: number;
  height: number;
  /** Original video pixels per gray pixel. */
  scale: number;
  data: Uint8Array[];
}

/** Longest side of the grayscale frames. 360 px keeps bar tracking fast and memory under ~25 MB. */
const GRAY_MAX_DIM = 360;

// MediaPipe landmark indices used by the app.
export const LM = {
  leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12,
  leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24,
  leftKnee: 25, rightKnee: 26,
  leftAnkle: 27, rightAnkle: 28,
  leftHeel: 29, rightHeel: 30,
  leftToe: 31, rightToe: 32,
} as const;

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task";
const WASM_PATH = "/mediapipe/wasm";

/** Frames analysed per second of video. 15 is enough to find the bottom of a squat and keeps processing fast. */
export const SAMPLE_FPS = 15;

let landmarkerPromise: Promise<PoseLandmarker> | null = null;
let clockMs = 0;

async function createLandmarker(delegate: "GPU" | "CPU"): Promise<PoseLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  return PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

/** Loads the pose model once per page; tries the GPU first and falls back to the CPU. */
export function getLandmarker(): Promise<PoseLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = createLandmarker("GPU").catch(() => createLandmarker("CPU"));
    landmarkerPromise.catch(() => {
      landmarkerPromise = null; // allow a retry after a network failure
    });
  }
  return landmarkerPromise;
}

function seek(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onSeeked = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error("The video stopped decoding during analysis.")); };
    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    video.currentTime = timeSec;
  });
}

/**
 * Runs pose estimation on the video at SAMPLE_FPS by seeking frame by frame.
 * Seeking (instead of playing) makes every run see the same frames, so results are reproducible.
 */
export async function runPose(
  videoUrl: string,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<{ track: PoseTrack; gray: GrayFrames }> {
  const landmarker = await getLandmarker();

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = videoUrl;
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error("The video could not be loaded for analysis."));
  });

  const duration = video.duration;
  const total = Math.floor(duration * SAMPLE_FPS);
  const frames: PoseFrame[] = [];

  const scale = Math.max(video.videoWidth, video.videoHeight) / GRAY_MAX_DIM;
  const gw = Math.round(video.videoWidth / scale);
  const gh = Math.round(video.videoHeight / scale);
  const grayCanvas = document.createElement("canvas");
  grayCanvas.width = gw;
  grayCanvas.height = gh;
  const grayCtx = grayCanvas.getContext("2d", { willReadFrequently: true })!;
  const gray: GrayFrames = { width: gw, height: gh, scale, data: [] };

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) throw new DOMException("Analysis cancelled", "AbortError");
    const timeSec = i / SAMPLE_FPS;
    await seek(video, timeSec);
    // In VIDEO mode the landmarker needs strictly increasing timestamps across ALL calls,
    // including a second video analysed on the same page, so we use a page-wide clock.
    clockMs += Math.round(1000 / SAMPLE_FPS);
    const result = landmarker.detectForVideo(video, clockMs);
    const pose = result.landmarks[0];
    frames.push({
      index: i,
      timeSec,
      landmarks: pose ? pose.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility ?? 0 })) : null,
    });
    gray.data.push(toGray(grayCtx, video, gw, gh));
    if (i % 5 === 0) onProgress(i / total);
  }
  onProgress(1);
  return { track: { fps: SAMPLE_FPS, width: video.videoWidth, height: video.videoHeight, frames }, gray };
}

function toGray(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, w: number, h: number): Uint8Array {
  ctx.drawImage(video, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    out[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8; // Rec. 601 luma
  }
  return out;
}
