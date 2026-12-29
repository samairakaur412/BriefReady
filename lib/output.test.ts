/**
 * @file lib/output.test.ts
 * @description Comprehensive Vitest unit test suite for BriefReady's output pipeline:
 * - `buildQuestions` (`lib/questionnaire.ts`)
 * - `buildBrief` (`lib/briefGenerator.ts`)
 * - `buildChecklist` (`lib/checklist.ts`)
 *
 * Tests both realistic messy client requests (via `fixtures/sample.json`) and strict
 * edge cases (empty inputs, 7-question cap, priority ordering, TBC formatting, and
 * preventing unverified items from leaking into deliverables).
 */

import { describe, it, expect } from "vitest";
import sample from "../fixtures/sample.json";
import type { Item } from "./schema";
import { buildQuestions } from "./questionnaire";
import { buildBrief } from "./briefGenerator";
import { buildChecklist } from "./checklist";

const sampleConfirmed = sample.confirmed as Item[];
const sampleUnclear = sample.unclear as Item[];
const sampleMissing = sample.missing as Item[];

describe("buildQuestions", () => {
  it("generates ranked questions from a realistic messy client request (fixtures/sample.json)", () => {
    // Proves that missing decisions (budget, content owner, pages, approver) are asked
    // before unclear wording ("modern", "ASAP"), with 1-based priority and clear reasons.
    const questions = buildQuestions(sampleUnclear, sampleMissing);

    expect(questions).toHaveLength(6);
    expect(questions[0]).toEqual({
      text: "Please confirm: budget?",
      priority: 1,
      reason: "The client's message does not say this.",
    });
    expect(questions[4]).toEqual({
      text: 'You wrote "modern". Can you be more specific?',
      priority: 5,
      reason: "Modern can mean many styles.",
    });
    expect(questions.map((q) => q.priority)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("returns an empty array when both unclear and missing are empty", () => {
    // Proves the questionnaire gracefully handles a fully specified client request.
    expect(buildQuestions([], [])).toEqual([]);
  });

  it("caps output at 7 questions and preserves missing-first priority ordering", () => {
    // Proves that even if a messy request has >7 gaps, the client isn't overwhelmed
    // and missing items always take priority 1..N ahead of unclear items.
    const manyMissing: Item[] = Array.from({ length: 5 }, (_, i) => ({
      id: `m-${i}`,
      category: "decision",
      claim: `Missing item ${i + 1}`,
      status: "missing",
      reason: "Not mentioned.",
    }));
    const manyUnclear: Item[] = Array.from({ length: 5 }, (_, i) => ({
      id: `u-${i}`,
      category: "style",
      claim: `Unclear item ${i + 1}`,
      status: "unclear",
      quote: `vague-${i + 1}`,
      reason: "Too vague.",
    }));

    const questions = buildQuestions(manyUnclear, manyMissing);

    expect(questions).toHaveLength(7);
    expect(questions.map((q) => q.priority)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // First 5 must be the missing items; remaining 2 must be the first 2 unclear items.
    expect(questions[0].text).toBe("Please confirm: missing item 1?");
    expect(questions[4].text).toBe("Please confirm: missing item 5?");
    expect(questions[5].text).toBe('You wrote "vague-1". Can you be more specific?');
    expect(questions[6].text).toBe('You wrote "vague-2". Can you be more specific?');
  });
});

describe("buildBrief", () => {
  it("formats a realistic messy client request with Confirmed items and TBC for undecided items", () => {
    // Proves that confirmed items appear under "Confirmed" and both unclear and missing
    // items are grouped under "To be confirmed" with `: TBC` to match the frontend UI.
    const brief = buildBrief(sampleConfirmed, sampleUnclear, sampleMissing);

    expect(brief).toContain("PROJECT BRIEF");
    expect(brief).toContain("Confirmed\n- Bakery website\n- Menu page\n- Contact form");
    expect(brief).toContain('- "modern" needs a clear meaning: TBC');
    expect(brief).toContain('- "ASAP" needs a clear meaning: TBC');
    expect(brief).toContain("- Budget: TBC");
    expect(brief).not.toContain("To be confirmed\n- Nothing");
  });

  it("renders a fallback line when no items are confirmed", () => {
    // Proves the brief never leaves an awkward blank "Confirmed" section.
    const brief = buildBrief([], sampleUnclear, []);

    expect(brief).toContain("Confirmed\n- Nothing confirmed yet");
    expect(brief).toContain('- "modern" needs a clear meaning: TBC');
  });

  it("handles all-empty inputs cleanly", () => {
    // Proves empty inputs still produce a valid, well-structured brief skeleton.
    const brief = buildBrief([], [], []);

    expect(brief).toBe("PROJECT BRIEF\n\nConfirmed\n- Nothing confirmed yet\n\nTo be confirmed");
  });
});

describe("buildChecklist", () => {
  it("extracts only deliverable and feature claims from a realistic request", () => {
    // Proves that confirmed deliverables/features become actionable checklist items.
    const checklist = buildChecklist(sampleConfirmed);

    expect(checklist).toEqual(["Bakery website", "Menu page", "Contact form"]);
  });

  it("returns an empty array when confirmed is empty", () => {
    // Proves empty confirmed input yields an empty checklist.
    expect(buildChecklist([])).toEqual([]);
  });

  it("never includes unclear, missing, or non-deliverable items", () => {
    // Proves that even if non-deliverable categories (budget, date) are confirmed,
    // or if unclear/missing items are accidentally passed, only confirmed deliverables/features pass.
    const mixed: Item[] = [
      ...sampleConfirmed,
      {
        id: "c-budget",
        category: "budget",
        claim: "$5,000 budget",
        status: "confirmed",
        reason: "Explicitly stated.",
      },
      ...sampleUnclear,
      ...sampleMissing,
    ];

    // Note: buildChecklist only accepts confirmed items by contract; here we verify
    // it filters out non-deliverable categories like "budget" and "decision"/"style"
    // if they are present.
    const checklist = buildChecklist(mixed);

    expect(checklist).toEqual(["Bakery website", "Menu page", "Contact form"]);
    expect(checklist).not.toContain("$5,000 budget");
    expect(checklist).not.toContain("Budget");
    expect(checklist).not.toContain('"modern" needs a clear meaning');
  });
});
