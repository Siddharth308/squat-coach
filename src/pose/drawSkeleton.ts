import type { Point } from "./runPose";
import { SIDE_INDICES, VISIBILITY_THRESHOLD, type Side } from "./side";

const COLORS = { bone: "#38bdf8", joint: "#f8fafc", uncertain: "#f59e0b" };

/** Draws one side of the body. Uncertain points are hollow and orange, with dashed bones. */
export function drawSkeleton(ctx: CanvasRenderingContext2D, lms: Point[], side: Side, w: number, h: number) {
  const s = SIDE_INDICES[side];
  const bones: [number, number][] = [
    [s.ear, s.shoulder], [s.shoulder, s.hip], [s.hip, s.knee], [s.knee, s.ankle],
    [s.ankle, s.heel], [s.heel, s.toe], [s.toe, s.ankle],
    [s.shoulder, s.elbow], [s.elbow, s.wrist],
  ];
  const sure = (i: number) => lms[i].visibility >= VISIBILITY_THRESHOLD;

  ctx.lineWidth = 3;
  for (const [a, b] of bones) {
    const certain = sure(a) && sure(b);
    ctx.strokeStyle = certain ? COLORS.bone : COLORS.uncertain;
    ctx.setLineDash(certain ? [] : [6, 5]);
    ctx.beginPath();
    ctx.moveTo(lms[a].x * w, lms[a].y * h);
    ctx.lineTo(lms[b].x * w, lms[b].y * h);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  for (const i of new Set(bones.flat())) {
    const p = lms[i];
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, 5, 0, Math.PI * 2);
    if (sure(i)) {
      ctx.fillStyle = COLORS.joint;
      ctx.fill();
    } else {
      // Hollow marker = the model is not confident this point is visible.
      ctx.strokeStyle = COLORS.uncertain;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}
