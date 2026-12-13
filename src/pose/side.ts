import { LM, type PoseTrack } from "./runPose";

export type Side = "left" | "right";

/** Landmark indices for one side of the body. */
export interface SideIndices {
  ear: number; shoulder: number; elbow: number; wrist: number;
  hip: number; knee: number; ankle: number; heel: number; toe: number;
}

export const SIDE_INDICES: Record<Side, SideIndices> = {
  left: { ear: LM.leftEar, shoulder: LM.leftShoulder, elbow: 13, wrist: LM.leftWrist, hip: LM.leftHip, knee: LM.leftKnee, ankle: LM.leftAnkle, heel: LM.leftHeel, toe: LM.leftToe },
  right: { ear: LM.rightEar, shoulder: LM.rightShoulder, elbow: 14, wrist: LM.rightWrist, hip: LM.rightHip, knee: LM.rightKnee, ankle: LM.rightAnkle, heel: LM.rightHeel, toe: LM.rightToe },
};

/** Below this visibility a landmark is drawn and treated as uncertain. */
export const VISIBILITY_THRESHOLD = 0.5;

/**
 * In a side view, one side of the body faces the camera. We analyse the side whose
 * hip, knee and ankle landmarks are more visible on average across the video.
 */
export function pickCameraSide(track: PoseTrack): { side: Side; meanVisibility: number } {
  const score = (s: Side) => {
    const ids = SIDE_INDICES[s];
    let sum = 0;
    let n = 0;
    for (const f of track.frames) {
      if (!f.landmarks) continue;
      for (const i of [ids.hip, ids.knee, ids.ankle, ids.shoulder]) {
        sum += f.landmarks[i].visibility;
        n++;
      }
    }
    return n ? sum / n : 0;
  };
  const l = score("left");
  const r = score("right");
  return l >= r ? { side: "left", meanVisibility: l } : { side: "right", meanVisibility: r };
}
