import { analyzeGaps } from "./gapAnalysis";
import type { AnalyzeResponse, Candidate } from "./schema";

/** An invented reply to the sample request. It works without the AI, and our own rules still check it. */
export const SAMPLE_REPLY =
  "Thanks! We need 5 pages. It has to be live by 14 February. Our budget is $900. My sister Anu gives the final approval. Maybe online cake orders too?";

const CANDIDATES: Candidate[] = [
  { claim: "5 pages", category: "constraint", quote: "5 pages" },
  { claim: "Live by 14 February", category: "date", quote: "live by 14 February" },
  { claim: "Budget is $900", category: "budget", quote: "budget is $900" },
  { claim: "Sister Anu gives the final approval", category: "responsibility", quote: "My sister Anu gives the final approval" },
  { claim: "Online cake orders", category: "feature", quote: "online cake orders" },
];

export const checkSampleReply = (): AnalyzeResponse => ({
  originalRequest: SAMPLE_REPLY,
  ...analyzeGaps(SAMPLE_REPLY, CANDIDATES),
  questions: [],
  brief: "",
  deliverables: [],
});
