import {
  AnalyzeRequestSchema,
  ExtractionSchema,
  type AnalyzeResponse,
  type ErrorResponse,
} from "@/lib/schema";
import { extractCandidates } from "@/lib/gemini";
import { analyzeGaps } from "@/lib/gapAnalysis";
import { buildQuestions } from "@/lib/questionnaire";
import { buildBrief } from "@/lib/briefGenerator";
import { buildChecklist } from "@/lib/checklist";

export const maxDuration = 60; // seconds Vercel lets this run

function fail(message: string, status: number) {
  return Response.json({ error: message } satisfies ErrorResponse, { status });
}

// Try once, and once more if it fails. Never more than that.
async function extractWithOneRetry(request: string) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return ExtractionSchema.parse(await extractCandidates(request));
    } catch (error) {
      // Log only the type of error, never the client's text.
      console.error("extraction failed", attempt, error instanceof Error ? error.name : "unknown");
    }
  }
  return null;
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

  const { request } = input.data;
  const extraction = await extractWithOneRetry(request);
  if (!extraction) {
    return fail("The AI is not responding right now. Please try again in a minute.", 502);
  }

  const gaps = analyzeGaps(request, extraction.candidates, extraction.names);
    if (gaps.confirmed.length === 0 && gaps.unclear.length === 0) {
    return fail("We couldn't find a project request in this. Please check that you pasted the right message.", 422);
  }
  const result: AnalyzeResponse = {
    originalRequest: request,
    ...gaps,
    questions: buildQuestions(gaps.unclear, gaps.missing),
    brief: buildBrief(gaps.confirmed, gaps.unclear, gaps.missing),
    deliverables: buildChecklist(gaps.confirmed),
  };
  return Response.json(result);
}
