import { z } from "zod";

// 1. What the browser sends us
export const AnalyzeRequestSchema = z.object({
  request: z
    .string()
    .max(5000, "Please keep the request under 5,000 characters.")
    .refine((text) => text.trim().length > 0, "Please paste a client request."),
});

// 2. What Gemini gives us (only a proposal, never trusted)
export const CategorySchema = z.enum([
  "deliverable",
  "feature",
  "constraint",
  "date",
  "budget",
  "responsibility",
  "style",
]);

export const CandidateSchema = z.object({
  category: CategorySchema,
  claim: z.string().min(1),
  quote: z.string(),
  // The AI thinks this could mean different things. It can only make a label more careful.
  vague: z.boolean().optional().catch(undefined),
});

export const ExtractionSchema = z.object({
  candidates: z.array(CandidateSchema).max(40),
  // Names in the message, such as "Modern Bakery", so their words are not read as wishes
  names: z.array(z.string()).catch([]).default([]),
});

// 3. What our own code decides
export type Status = "confirmed" | "unclear" | "missing" | "blocked";
export type Category = z.infer<typeof CategorySchema>;
export type Candidate = z.infer<typeof CandidateSchema>;

export type Item = {
  id: string;
  category: Category | "decision";
  claim: string;
  status: Status;
  reason: string;
  quote?: string; // missing items have no quote
  evidenceStart?: number; // position in the ORIGINAL text
  evidenceEnd?: number;
};

export type Question = {
  text: string;
  priority: number; // 1 = ask first
  reason: string; // what it blocks: price, start or finish
};

// 4. What the browser gets back
export type AnalyzeResponse = {
  originalRequest: string;
  confirmed: Item[];
  unclear: Item[];
  missing: Item[];
  blocked: Item[];
  questions: Question[];
  brief: string;
  deliverables: string[];
  rulesOnly?: boolean; // true when the AI could not be reached
};

export type ErrorResponse = { error: string };
