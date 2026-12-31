import { describe, expect, test, vi } from "vitest";
import { addKnown, answer, applyReply, checklistFrom, detailsFrom, type EditableItem } from "./edits";
import { wrongWeekday } from "./dates";
import { analyzeGaps } from "./gapAnalysis";
import { inputFor } from "./gemini";
import { findAmounts } from "./money";
import type { AnalyzeResponse, Candidate } from "./schema";
import { itemsInOrder, questionsToShow } from "./screen";
import { safeQuestion } from "./verifier";

vi.mock("server-only", () => ({}));

const read = (request: string, candidates: Candidate[], extra = {}) =>
  ({ originalRequest: request, ...analyzeGaps(request, candidates, [], extra), questions: [], brief: "", deliverables: [] }) as AnalyzeResponse;
const items = (request: string, candidates: Candidate[]): EditableItem[] => itemsInOrder(read(request, candidates));
const detail = (list: EditableItem[], title: string) => detailsFrom(list).find((d) => d.title === title)?.value;

const MESSAGE = "I have 10k to make a website, but boss said 5k , ill add my 3k , do by sat 3rd jan 27, keep login , therapy page , ai reply, rate limiter , use claude , pink colour";
// What Gemini really returned for this message: only the first amount
const ONLY_FIRST: Candidate[] = [
  { claim: "10k to make a website", category: "budget", quote: "10k" },
  { claim: "by sat 3rd jan 27", category: "date", quote: "sat 3rd jan 27" },
  { claim: "login", category: "feature", quote: "login" },
  { claim: "ai reply", category: "feature", quote: "ai reply" },
];

describe("several amounts", () => {
  const list = items(MESSAGE, ONLY_FIRST);
  test("the first amount is not taken as the budget", () => {
    expect(list.filter((i) => i.category === "budget").map((i) => [i.quote, i.status])).toEqual([
      ["10k", "unclear"], ["boss said 5k", "unclear"], ["ill add my 3k", "unclear"],
    ]);
    expect(detail(list, "Budget")).toBeNull();
  });
  test("one question asks for the total", () => {
    const asked = questionsToShow(list).filter((q) => /budget/i.test(q.text));
    expect(asked.map((q) => q.text)).toEqual(["You mentioned “10k”, “boss said 5k” and “ill add my 3k”. What is the total budget for this project?"]);
  });
  test("three amounts take one place in the list of questions", () => {
    const list = items(MESSAGE, [...ONLY_FIRST, { claim: "rate limiter", category: "feature", quote: "rate limiter", vague: true, question: "Who should the limit apply to?" }]);
    expect(questionsToShow(list).map((q) => q.text)).toContain("Who should the limit apply to?");
  });
  test("the AI's own question is used when it lists them all", () => {
    const question = "Your boss said 5k and you would add 3k. Is that the whole budget, or do you have 10k?";
    const all = items(MESSAGE, ["I have 10k", "boss said 5k", "ill add my 3k"].map((quote) => ({ claim: quote, category: "budget" as const, quote, vague: true, settles: "Budget" as const, question })));
    expect(all.filter((i) => i.category === "budget")).toHaveLength(3);
    expect(questionsToShow(all).filter((q) => q.text === question)).toHaveLength(1);
  });
  test("an answer in any words settles all of them", () => {
    const first = list.find((i) => i.category === "budget")!;
    const after = addKnown(list, "new", "8k from my boss and me").items;
    expect(first.status).toBe("unclear");
    expect(after.filter((i) => i.category === "budget")).toHaveLength(1);
    expect(detail(after, "Budget")).toBe("8k from my boss and me");
  });
  test("a price for one part is not the budget", () => {
    const parts = items("logo for 2k and website for 10k", [
      { claim: "logo for 2k", category: "budget", quote: "logo for 2k" },
      { claim: "website for 10k", category: "budget", quote: "website for 10k" },
    ]);
    expect(parts.filter((i) => i.category === "budget").every((i) => i.status === "confirmed")).toBe(true);
  });
  test.each([
    ["Budget is 5k to 10k", 2], ["we have 10k followers", 0], ["5 page site", 0], ["i sell candles at 500 rs each", 0], ["papa will give ₹20,000", 1], ["free delivery on orders above 500 rs", 0],
  ])("%s", (text, count) => expect(findAmounts(text)).toHaveLength(count));
  test("a range is one budget", () => {
    const range = items("Budget is 5k to 10k", [{ claim: "Budget is 5k to 10k", category: "budget", quote: "Budget is 5k to 10k" }]);
    expect(range.filter((i) => i.category === "budget").map((i) => i.status)).toEqual(["confirmed"]);
  });
  test("a single amount the AI missed is asked about, not lost", () => {
    const list = items("i have 10k, make a logo", [{ claim: "logo", category: "deliverable", quote: "logo" }]);
    expect(questionsToShow(list).map((q) => q.text)).toContain("You wrote “i have 10k”. Is that the total budget for this project?");
  });
});

describe("dates", () => {
  test("a weekday that does not fit is asked about", () => {
    expect(wrongWeekday("sat 3rd jan 27")).toBe("3 January 2027 is a Sunday.");
    expect(wrongWeekday("sun 3rd jan 27")).toBeNull();
    expect(wrongWeekday("sat 3rd jan")).toBeNull();
    expect(questionsToShow(items(MESSAGE, ONLY_FIRST)).map((q) => q.text)).toContain("You wrote “sat 3rd jan 27”, but 3 January 2027 is a Sunday. Which date is right?");
  });
});

describe("who gives the content", () => {
  test.each(["I'll give the pics", "ill provide the content and pics", "Client will give pics"])("%s", (quote) => {
    const list = items(`need a website. ${quote}`, [{ claim: "Client gives the pics", category: "responsibility", quote, settles: "Who supplies the content" }]);
    expect(list.find((i) => i.quote === quote)?.status).toBe("confirmed");
    expect(detail(list, "Text and pictures")).toBeTruthy();
    expect(questionsToShow(list).some((q) => /pictures/.test(q.text))).toBe(false);
  });
  test("giving money is not giving content", () => {
    expect(analyzeGaps("website. I will give 5k", []).missing.map((i) => i.claim)).toContain("Who supplies the content");
  });
});

describe("replies are read next to the questions", () => {
  const before = items("i need a website with ai reply", [
    { claim: "website", category: "deliverable", quote: "website" },
    { claim: "ai reply", category: "feature", quote: "ai reply", vague: true, question: "Should the AI answer visitors by itself, or only suggest replies?" },
  ]);
  const asked = questionsToShow(before);
  const open = asked.map((q) => ({ id: q.itemId!, question: q.text }));
  const number = (part: RegExp) => asked.findIndex((q) => part.test(q.text)) + 1;
  const reply = "by itself. me and my wife. ill give the pics";
  const data = read(reply, [
    { claim: "by itself", category: "feature", quote: "by itself", answers: number(/AI answer/) },
    { claim: "Client and wife", category: "responsibility", quote: "me and my wife", answers: number(/approval/), settles: "Who approves the finished work" },
    { claim: "Client gives the pics", category: "responsibility", quote: "ill give the pics", settles: "Who supplies the content" },
  ], { open });
  const { items: after, answered } = applyReply(before, data, 1, (id) => asked.find((q) => q.itemId === id)?.text);
  test("the AI's question is shown", () => expect(number(/AI answer/)).toBeGreaterThan(0));
  test("short answers reach the checklist", () => {
    expect(checklistFrom(after).map((r) => r.text)).toEqual(["website", "ai reply: by itself"]);
    expect(detail(after, "Final approval")).toBeTruthy();
    expect(detail(after, "Text and pictures")).toBe("Client gives the pics");
    expect(answered).toHaveLength(3);
  });
  test("the AI sees the earlier message and the questions", () => {
    const input = inputFor(reply, { earlier: "i need a website", open }, "m");
    expect(input).toContain("i need a website");
    expect(input).toContain(`1. ${open[0].question}`);
    expect(input.endsWith(`<<<reply m>>>\n${reply}\n<<<end m>>>`)).toBe(true);
  });
});

describe("what the user types", () => {
  const start = items("i need a website for my bakery", [{ claim: "website", category: "deliverable", quote: "website" }]);
  test("answers open questions", () => {
    let list = start;
    for (const words of ["budget is 8k", "by 9 march", "client will give the pics", "my partner approves it", "5 pages"]) {
      const next = addKnown(list, words, words);
      expect(next.answers, words).toBeDefined();
      list = next.items;
    }
    expect(detailsFrom(list).every((d) => d.value)).toBe(true);
    expect(questionsToShow(list)).toEqual([]);
  });
  test("something to make goes in the checklist, a limit does not", () => {
    expect(checklistFrom(addKnown(start, "a", "gallery page").items).map((r) => r.text)).toEqual(["website", "gallery page"]);
    expect(checklistFrom(addKnown(start, "a", "no popups").items)).toHaveLength(1);
  });
  test("yes keeps what it was about", () => {
    const list = items("site with ai reply", [{ claim: "ai reply", category: "feature", quote: "ai reply", vague: true }]);
    expect(checklistFrom(answer(list, list[0].id, "yes")).map((r) => r.text)).toEqual(["ai reply: yes"]);
  });
});

test("a question from the AI can't bring in a new number or a link", () => {
  expect(safeQuestion("Is 8k the total?", "boss 5k, me 3k")).toBeUndefined();
  expect(safeQuestion("Is it 5k plus your 3k?", "boss 5k, me 3k")).toBe("Is it 5k plus your 3k?");
  expect(safeQuestion("Which two or three websites do you like?", "modern")).toBeDefined();
  expect(safeQuestion("See https://x.com ok?", "")).toBeUndefined();
  expect(safeQuestion("Tell me more.", "")).toBeUndefined();
});
