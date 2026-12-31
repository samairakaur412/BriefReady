import {
  AnalyzeRequestSchema,
  type AnalyzeResponse,
  type ErrorResponse,
} from "@/lib/schema";
import { extractCandidates } from "@/lib/gemini";
import { tryAI } from "@/lib/tryAI";
import { analyzeGaps } from "@/lib/gapAnalysis";
import { buildQuestions } from "@/lib/questionnaire";
import { buildBrief } from "@/lib/briefGenerator";
import { buildChecklist } from "@/lib/checklist";

export const maxDuration = 60; // seconds Vercel lets this run

function fail(message: string, status: number) {
  return Response.json({ error: message } satisfies ErrorResponse, { status });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const input = AnalyzeRequestSchema.safeParse(body);
  if (!input.success) {
    const tooLong = typeof body?.request === "string" && body.request.length > 5000;
    return fail(
      tooLong
        ? "Please keep the request under 5,000 characters."
        : "Please paste a client request.",
      400,
    );
  }

  const { request, context } = input.data;
  // If the AI is busy, our own rules still find vague words and gaps, and the page says so.
  const extraction = await tryAI(() => extractCandidates(request, context));
  const gaps = analyzeGaps(request, extraction?.candidates ?? [], extraction?.names, context);
  if (extraction && gaps.confirmed.length === 0 && gaps.unclear.length === 0) {
    if (context) return fail("We couldn't find an answer in this reply. Please check that you pasted the right message.", 422);
    return fail("We couldn't find a project request in this. Please check that you pasted the right message.", 422);
  }

  const result: AnalyzeResponse = {
    originalRequest: request,
    ...gaps,
    questions: buildQuestions(gaps.unclear, gaps.missing),
    brief: buildBrief(gaps.confirmed, gaps.unclear, gaps.missing),
    deliverables: buildChecklist(gaps.confirmed),
    rulesOnly: !extraction,
  };
  return Response.json(result);
}
