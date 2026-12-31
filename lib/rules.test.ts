import { describe, expect, test } from "vitest";
import { withDate, resolveDate } from "./dates";
import { addKnown, answer, checklistFrom, checklistText, deadlineFrom, detailsFrom, inGroups, type EditableItem } from "./edits";
import { analyzeGaps } from "./gapAnalysis";
import { readByRules } from "./ruleReader";
import { itemsInOrder, questionsToShow } from "./screen";

const read = (message: string): EditableItem[] => itemsInOrder(analyzeGaps(message, readByRules(message)) as never);
const confirmed = (message: string) => read(message).filter((i) => i.status === "confirmed").map((i) => i.claim);
const detail = (list: EditableItem[], title: string) => detailsFrom(list).find((d) => d.title === title)?.value;

describe("reading without the AI", () => {
  test.each([
    ["i need a modern website for my bakery where people can browse cakes and place orders within 2 weeks", ["website", "browse cakes", "place orders", "within 2 weeks"]],
    ["We want an online store for handmade candles. No login needed. Budget is 30k.", ["online store", "No login", "Budget is 30k"]],
    ["Hi, I need a website for my bakery. No login needed. My sister will send the photos.", ["website", "No login", "My sister will send the photos"]],
    ["need app two weeks from now, budget 50000, maybe a blog. i will send the logo", ["app", "two weeks from now", "budget 50000", "i will send the logo"]],
    ["I'll give the pics, total is 8k, my wife approves", ["I'll give the pics", "total is 8k", "my wife approves"]],
    ["keep login , therapy page , ai reply, rate limiter , use claude , pink colour", ["login", "therapy page", "ai reply", "rate limiter", "use claude", "pink colour"]],
  ])("%s", (message, expected) => expect(confirmed(message)).toEqual(expected));

  test("every quote is the client's own words", () => {
    const message = "Need a poster and logo by 9 March, budget is ₹20,000. Maybe a video.";
    for (const item of read(message).filter((i) => i.quote)) expect(message.slice(item.evidenceStart, item.evidenceEnd)).toBe(item.quote);
    expect(read(message).find((i) => i.quote === "video")?.status).toBe("unclear");
  });
  test("things that exist already, and small talk, are not requirements", () => {
    expect(confirmed("Fix the menu on my restaurant website")).toEqual([]);
    expect(confirmed("hello how are you")).toEqual([]);
  });
  test("a range is asked about once", () =>
    expect(read("Can you do a video for 5k to 10k?").filter((i) => i.category === "budget").map((i) => i.quote)).toEqual(["5k to 10k"]));
  test("the details are filled in", () => {
    const list = read("need app in two weeks, budget 50000. My sister will send the photos");
    expect([detail(list, "Deadline"), detail(list, "Budget"), detail(list, "Text and pictures")]).toEqual(["in two weeks", "budget 50000", "My sister will send the photos"]);
  });
});

describe("dates are worked out", () => {
  const today = "2026-12-31";
  test.each(["two weeks from now", "do it two weeks from now", "need it in two weeks", "within 2 weeks time", "after 2 weeks", "in a fortnight"])("%s", (words) =>
    expect(resolveDate(words, words, today)).toBe("2027-01-14"));
  test.each(["in 3-4 weeks", "2 weeks after approval", "in 2 weeks of launch", "next friday"])("%s is not exact", (words) =>
    expect(resolveDate(words, words, today)).toBeNull());
  test("typed answers too, and only once", () => {
    expect(withDate("two weeks from now", today)).toBe("14 January 2027 (two weeks from now)");
    expect(withDate("1 January 2027 (tomorrow)", today)).toBe("1 January 2027 (tomorrow)");
    expect(withDate("9 march", today)).toBe("9 march");
    const start = read("i need a website for my bakery");
    const gap = start.find((i) => i.claim === "Launch date")!;
    for (const list of [answer(start, gap.id, "two weeks from now"), addKnown(start, "x", "two weeks from now").items]) {
      expect(detail(list, "Deadline")).toMatch(/^\d+ \w+ \d{4} \(two weeks from now\)$/);
    }
  });
  test("a date picked in the calendar is the deadline", () => {
    const list = read("website within 2 weeks").map((i) => (i.category === "date" ? { ...i, claim: "10 February 2027", byUser: "decision" as const, decision: "Launch date" } : i));
    expect(detail(list, "Deadline")).toBe("10 February 2027");
  });
  test("the copied checklist has the date", () => {
    const message = "website within 2 weeks";
    const list = read(message);
    expect(checklistText(list, [], [], deadlineFrom(list, [message], [today]))).toContain("Deadline: 14 January 2027 (within 2 weeks)");
  });
});

test("confirmed comes first, then unclear, then missing", () => {
  const list = inGroups(read("i need a modern website for my bakery within 2 weeks"));
  const order = list.map((i) => i.status);
  expect(order).toEqual([...order].sort((a, b) => ["confirmed", "unclear", "missing"].indexOf(a) - ["confirmed", "unclear", "missing"].indexOf(b)));
  expect(order[0]).toBe("confirmed");
  expect(checklistFrom(list).map((r) => r.text)).toEqual(["website"]);
  expect(questionsToShow(list).length).toBeGreaterThan(0);
});
