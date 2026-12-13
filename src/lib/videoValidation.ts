// Upload rules shown in the UI and enforced before processing.
export const UPLOAD_LIMITS = {
  acceptedTypes: ["video/mp4", "video/webm", "video/quicktime"],
  acceptAttr: "video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov",
  maxBytes: 100 * 1024 * 1024,
  minSeconds: 2,
  maxSeconds: 60,
} as const;

export interface VideoMeta {
  url: string;
  durationSec: number;
  width: number;
  height: number;
}

export class UploadError extends Error {}

/** Checks type and size, then loads metadata to check that the browser can decode it and the duration fits. */
export async function validateVideo(file: File): Promise<VideoMeta> {
  const typeOk =
    (UPLOAD_LIMITS.acceptedTypes as readonly string[]).includes(file.type) ||
    /\.(mp4|webm|mov)$/i.test(file.name);
  if (!typeOk) {
    throw new UploadError(`"${file.name}" is not a supported format. Please upload an MP4, WebM or MOV file.`);
  }
  if (file.size > UPLOAD_LIMITS.maxBytes) {
    const mb = (file.size / 1024 / 1024).toFixed(0);
    throw new UploadError(`The file is ${mb} MB. The limit is 100 MB; trim the video or export it at a lower resolution.`);
  }

  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () =>
        reject(
          new UploadError(
            "Your browser could not decode this video. iPhone HEVC (.mov) files often fail in Chrome; export as H.264 MP4 and try again.",
          ),
        );
      video.src = url;
    });
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }

  const durationSec = video.duration;
  if (!Number.isFinite(durationSec) || durationSec < UPLOAD_LIMITS.minSeconds) {
    URL.revokeObjectURL(url);
    throw new UploadError("The video is too short. Record at least one full squat (2 seconds or more).");
  }
  if (durationSec > UPLOAD_LIMITS.maxSeconds) {
    URL.revokeObjectURL(url);
    throw new UploadError(`The video is ${Math.round(durationSec)} seconds long. The limit is 60 seconds; trim it to one set.`);
  }
  return { url, durationSec, width: video.videoWidth, height: video.videoHeight };
}
