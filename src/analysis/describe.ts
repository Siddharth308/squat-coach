/** Plain-English position of the hip relative to the knee line, never more precise than the noise allows. */
export function depthWords(margin: number, noise: number): "below the" | "above the" | "about level with the" {
  if (Math.abs(margin) <= noise) return "about level with the";
  return margin > 0 ? "below the" : "above the";
}
