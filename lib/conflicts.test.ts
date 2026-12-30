import { describe, expect, test } from "vitest";
import { applyReply, detailsFrom, relabel, type EditableItem } from "./edits";
import { analyzeGaps } from "./gapAnalysis";
import type { Candidate } from "./schema";
import { itemsInOrder, questionsToShow } from "./screen";
import { summarize } from "./summary";

const date = (claim: string, quote: string): Candidate => ({ category: "date", claim, quote });
const check = (message: string, candidates: Candidate[]) => ({ originalRequest: message, ...analyzeGaps(message, candidates), questions: [], brief: "", deliverables: [] });
const show = (message: string, candidates: Candidate[]): EditableItem[] => itemsInOrder(check(message, candidates));
const reply = (items: EditableItem[], message: string, candidates: Candidate[], from = 1) =>
  applyReply(items, check(message, candidates), from, (id) => questionsToShow(items).find((q) => q.itemId === id)?.text);
const deadline = (items: EditableItem[]) => detailsFrom(items).find((d) => d.title === "Deadline")?.value;
const status = (items: EditableItem[]) => items.filter((i) => i.status !== "missing").map((i) => `${i.status}: ${i.claim}`);

const ASAP = show("Need a logo. Need it ASAP.", [
  { category: "deliverable", claim: "Logo", quote: "logo" },
  date("ASAP deadline", "ASAP"),
]);
const TWO = "Deadline is 2 jan. Deadline is 1st feb.";
const both = [date("Deadline is 2 jan", "2 jan"), date("Deadline is 1st feb", "1st feb")];

describe("two different dates", () => {
  test("neither is confirmed, and ASAP is gone", () => {
    const { items } = reply(ASAP, TWO, both);
    expect(status(items)).toEqual(["confirmed: Logo", "unclear: Deadline is 2 jan", "unclear: Deadline is 1st feb"]);
    expect(deadline(items)).toBeNull();
  });
  test("one question asks which is right, and nothing counts as answered", () => {
    const { items, answered } = reply(ASAP, TWO, both);
    const asked = questionsToShow(items).filter((q) => q.text.includes("jan") || q.text.includes("feb"));
    expect(asked.map((q) => q.text)).toEqual(["You mentioned “2 jan” and “1st feb”. Which date is right?"]);
    expect(answered).toEqual([]);
  });
  test("it works when the AI calls them limits instead of dates", () => {
    const { items } = reply(ASAP, TWO, both.map((c) => ({ ...c, category: "constraint" as const })));
    expect(status(items)).toEqual(["confirmed: Logo", "unclear: Deadline is 2 jan", "unclear: Deadline is 1st feb"]);
  });
  test("a second reply settles it", () => {
    const { items } = reply(ASAP, TWO, both);
    const after = reply(items, "Sorry, 1 Feb is correct.", [date("1 Feb", "1 Feb")], 2);
    expect(status(after.items)).toEqual(["confirmed: Logo", "confirmed: 1 Feb"]);
    expect(deadline(after.items)).toBe("1 Feb");
  });
  test("choosing one yourself removes the other", () => {
    const { items } = reply(ASAP, TWO, both);
    const id = items.find((i) => i.claim.includes("feb"))!.id;
    expect(status(relabel(items, id, "confirmed"))).toEqual(["confirmed: Logo", "confirmed: Deadline is 1st feb"]);
  });
  test("they are caught in one message too", () => {
    expect(status(show(TWO, both))).toEqual(["unclear: Deadline is 2 jan", "unclear: Deadline is 1st feb"]);
  });
});

describe("dates that do not disagree", () => {
  test("one real date replaces ASAP", () => {
    const { items, answered } = reply(ASAP, "Deadline is 2 jan.", [both[0]]);
    expect(status(items)).toEqual(["confirmed: Logo", "confirmed: Deadline is 2 jan"]);
    expect(deadline(items)).toBe("Deadline is 2 jan");
    expect(answered).toHaveLength(1);
  });
  test("the same date written twice is fine", () => {
    const items = show("Launch by 2 January 2027. So, 2 jan.", [date("Launch by 2 January 2027", "by 2 January 2027"), date("2 jan", "2 jan")]);
    expect(status(items)).toEqual(["confirmed: Launch by 2 January 2027", "confirmed: 2 jan"]);
  });
  test("different things can have different dates", () => {
    const items = show("Logo by 5 January and website by 20 January.", [date("Logo by 5 January", "Logo by 5 January"), date("Posters by 20 January", "website by 20 January")]);
    expect(items.some((i) => i.reason.includes("different dates"))).toBe(false);
  });
});

describe("budgets", () => {
  const money = (quote: string): Candidate => ({ category: "budget", claim: `Budget is ${quote}`, quote });
  test("two budgets are asked about", () => {
    const items = show("Budget is 5k. Budget is 8k.", [money("5k"), money("8k")]);
    expect(status(items)).toEqual(["unclear: Budget is 5k", "unclear: Budget is 8k"]);
  });
  test("the client disagreeing with your own answer is asked about", () => {
    const mine: EditableItem = { id: "b", category: "decision", claim: "Budget: 20,000 rupees", status: "confirmed", reason: "", byUser: "decision", decision: "Budget" };
    const { items } = reply([mine], "Budget is $900", [money("$900")]);
    expect(status(items)).toEqual(["confirmed: Budget: 20,000 rupees", "unclear: Budget is $900"]);
    expect(questionsToShow(items)[0].text).toBe("I have the budget as 20,000 rupees, but you wrote “$900”. Which one is right?");
    expect(detailsFrom(items).find((d) => d.title === "Budget")?.value).toBeNull();
  });
});

describe("the summary", () => {
  test("is made only from the checked points", () => {
    expect(summarize(ASAP)).toEqual([
      { title: "They want", text: "Logo" },
      { title: "Still unclear", text: "ASAP deadline" },
      { title: "Not decided yet", text: "budget, who supplies the content, who approves the finished work" },
    ]);
  });
  test("says so when nothing is confirmed", () => {
    expect(summarize([])[0].text).toBe("Nothing confirmed yet");
  });
});
