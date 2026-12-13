/**
 * POST /api/assess  body: AssessInput (per-rep facts, no video, no images)  →  Assessment
 * Vercel serverless function (Web Request/Response signature). Also mounted by the Vite dev server.
 */
import Anthropic from "@anthropic-ai/sdk";
import { assess } from "../src/assess/assess.js";
import type { AssessInput } from "../src/assess/types.js";
import { claudeWriter, loadSkill } from "./_claude.js";

const MAX_REPS = 30;

function isInput(v: unknown): v is AssessInput {
  const o = v as AssessInput;
  return !!o && typeof o === "object" && Array.isArray(o.reps) && o.reps.length <= MAX_REPS && Array.isArray(o.videoProblems)
    && o.reps.every((r) => typeof r.rep === "number" && Array.isArray(r.problems) && Array.isArray(r.barProblems));
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "The request body must be JSON." }, { status: 400 });
  }
  if (!isInput(body)) return Response.json({ error: `Expected { reps: [...] } with at most ${MAX_REPS} reps.` }, { status: 400 });

  const { skillMd, rulesJson, rules } = loadSkill();
  const hasCredentials = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  try {
    const result = await assess(body, rules, hasCredentials ? claudeWriter(skillMd, rulesJson) : null);
    return Response.json(result);
  } catch (err) {
    const status = err instanceof Anthropic.APIError ? 502 : 500;
    return Response.json({ error: err instanceof Error ? err.message : "Assessment failed." }, { status });
  }
}
