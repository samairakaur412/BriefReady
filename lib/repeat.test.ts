import { expect, test } from "vitest";
import { analyzeGaps } from "./gapAnalysis";
import { itemsInOrder, questionsToShow } from "./screen";
import type { Candidate } from "./schema";

function ask(message: string, candidates: Candidate[], names: string[] = []) {
  const r = analyzeGaps(message, candidates, names);
  const items = itemsInOrder({ ...r, originalRequest: message, questions: [], brief: "", deliverables: [] });
  return { unclear: r.unclear.map((i) => i.claim), questions: questionsToShow(items) };
}

test("two vague points from the same words become one", () => {
  const { unclear, questions } = ask("We are ASAP Couriers and need a simple app. Need it ASAP.", [
    { category: "deliverable", claim: "Simple app", quote: "simple app" },
    { category: "style", claim: "Simple", quote: "simple app" },
    { category: "date", claim: "Need it ASAP", quote: "Need it ASAP" },
  ], ["ASAP Couriers"]);
  expect(unclear).toEqual(["Simple app", "Need it ASAP"]);
  expect(new Set(questions.map((q) => q.itemId)).size).toBe(questions.length);
});

test("different points from the same words stay, but are asked about once", () => {
  const { unclear, questions } = ask("Maybe a blog and a gallery.", [
    { category: "feature", claim: "Blog", quote: "a blog and a gallery" },
    { category: "feature", claim: "Gallery", quote: "a blog and a gallery" },
  ]);
  expect(unclear).toEqual(["Blog", "Gallery"]);
  expect(questions.filter((q) => q.text.includes("a blog and a gallery"))).toHaveLength(1);
});

test("a deadline word is not matched to the company name", () => {
  const message = "We are ASAP Couriers and need a simple app. Need it ASAP.";
  const r = analyzeGaps(message, [
    { category: "date", claim: "ASAP", quote: "ASAP" },
    { category: "deliverable", claim: "simple app", quote: "simple app" },
  ]);
  expect(r.unclear.map((i) => i.claim)).toEqual(["ASAP", "simple app"]);
  expect(r.unclear[0].evidenceStart).toBe(message.lastIndexOf("ASAP"));
});

test("a quote that includes the name still works", () => {
  const r = analyzeGaps("We need a logo for Modern Bakery.", [
    { category: "deliverable", claim: "Logo for Modern Bakery", quote: "logo for Modern Bakery" },
  ]);
  expect(r.confirmed).toHaveLength(1);
});
