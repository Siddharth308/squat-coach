import { defineConfig } from "vitest/config";

// Live evals call the Claude API and cost money, so they never run under `npm test`.
export default defineConfig({
  test: { include: ["evals/**/*.eval.ts"], testTimeout: 180_000, fileParallelism: false },
});
