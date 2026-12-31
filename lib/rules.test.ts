import { describe, expect, test } from "vitest";
import { absoluteDate, withDate, resolveDate } from "./dates";
import { addKnown, answer, briefFrom, checklistFrom, checklistText, deadlineFrom, detailsFrom, dueText, inGroups, partDeadlines, withDates, type EditableItem } from "./edits";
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
    expect(checklistText(list, [], [], deadlineFrom(list, [message], [today]))).toContain("Deadline: By 14 January 2027 (within 2 weeks)");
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

describe("a date for one part is not the deadline of the project", () => {
  const today = "2026-12-31";
  const MESSAGE = "Hi, I need a website for my clothing brand with a product catalogue, an About Us page, and a contact form. I also need a logo within 1 week so I can start printing the packaging. My budget for everything is ₹20,000, and I want a clean, premium look.";
  const ai = (message: string, rows: [string, string, string][]) =>
    itemsInOrder(analyzeGaps(message, rows.map(([claim, category, quote]) => ({ claim, category, quote })) as never) as never) as EditableItem[];
  const base: [string, string, string][] = [["website", "deliverable", "website"], ["product catalogue", "feature", "product catalogue"], ["₹20,000", "budget", "My budget for everything is ₹20,000"], ["clean, premium look", "style", "clean, premium look"]];
  const readings: [string, EditableItem[]][] = [
    ["rules only", read(MESSAGE)],
    ["AI, bare date", ai(MESSAGE, [...base, ["a logo", "deliverable", "a logo"], ["within 1 week", "date", "within 1 week"]])],
    ["AI, date with its thing", ai(MESSAGE, [...base, ["a logo", "deliverable", "a logo"], ["logo within 1 week", "date", "logo within 1 week"]])],
    ["AI, called a limit", ai(MESSAGE, [...base, ["a logo", "deliverable", "a logo"], ["within 1 week", "constraint", "within 1 week"]])],
    ["AI, one quote", ai(MESSAGE, [...base, ["a logo within 1 week", "deliverable", "a logo within 1 week"]])],
  ];
  test.each(readings)("%s", (_, list) => {
    expect(detail(list, "Deadline")).toBeNull();
    expect(partDeadlines(list, [MESSAGE], [today])).toMatchObject([{ title: "Logo deadline", value: "By 7 January 2027" }]);
    expect(list.some((i) => i.status === "missing" && i.claim === "Launch date")).toBe(true);
    expect(questionsToShow(list).map((q) => q.text)).toContainEqual(expect.stringMatching(/^You need the logo “.*within 1 week”\. When do you need everything else\?$/));
    expect(detail(list, "Budget")).toMatch(/20,000/);
    const copied = checklistText(list, [], [], deadlineFrom(list, [MESSAGE], [today]), partDeadlines(list, [MESSAGE], [today]));
    expect(copied).toContain("Deadline: TBC");
    expect(copied).toContain("Logo deadline: By 7 January 2027");
    expect(briefFrom(withDates(list, [MESSAGE], [today]))).toContain("by 7 January 2027");
  });
  test.each([
    ["I need a website and a logo within 1 week", "By 7 January 2027", []],
    ["Need a website by 9 March. Logo within 1 week.", "By 9 March 2027", ["Logo deadline"]],
    ["I need a website by 9 march and a logo within 1 week", "By 9 March 2027", ["Logo deadline"]],
    ["Need a poster within 1 week", "By 7 January 2027", []],
    ["Need a logo. Also a website. Finish everything within 1 week.", "By 7 January 2027", []],
    ["I need a website and a logo. The logo within 1 week please.", null, ["Logo deadline"]],
  ])("%s", (message, whole, parts) => {
    const list = read(message);
    const { item } = deadlineFrom(list, [message], [today]);
    expect(item ? dueText(item, [message], [today]) : null).toBe(whole);
    expect(partDeadlines(list, [message], [today]).map((p) => p.title)).toEqual(parts);
  });
  test("a date without a year is the next one", () => {
    expect(absoluteDate("by 15 January", today)).toBe("2027-01-15");
    expect(absoluteDate("sat 3rd jan 27", today)).toBeNull();
    expect(absoluteDate("5 to 9 march", today)).toBeNull();
    expect(absoluteDate("march 5", today)).toBe("2027-03-05");
  });
});

describe("every date is worked out, and each thing gets its own", () => {
  const today = "2026-12-31";
  test.each<[string, string, string[]]>([
    ["I need a logo within 2 weeks", "By 14 January 2027 (within 2 weeks)", []],
    ["need a website within one week", "By 7 January 2027 (within one week)", []],
    ["a website about cakes with a few pages in 2 weeks", "By 14 January 2027 (in 2 weeks)", []],
    ["I need a website for my shop. Logo in 1 week", "TBC", ["Logo deadline: By 7 January 2027 (in 1 week)"]],
    ["I need the project in 1 month and the logo in 1 week", "By 31 January 2027 (in 1 month)", ["Logo deadline: By 7 January 2027 (in 1 week)"]],
    ["project in 2 months, website in 1 month and logo in 1 week", "By 28 February 2027 (in 2 months)", ["Website deadline: By 31 January 2027 (in 1 month)", "Logo deadline: By 7 January 2027 (in 1 week)"]],
    ["website in 3 weeks, logo in 1 week and poster in 5 days", "By 21 January 2027 (in 3 weeks)", ["Logo deadline: By 7 January 2027 (in 1 week)", "Poster deadline: By 5 January 2027 (in 5 days)"]],
    ["Need an app by 20 march. The logo should be ready in 1 week. Posters by 15 feb.", "By 20 March 2027 (by 20 march)", ["Logo deadline: By 7 January 2027 (in 1 week)", "Posters deadline: By 15 February 2027 (by 15 feb)"]],
    ["video in 10 days, logo by friday", "By 10 January 2027", ["Video deadline: By 10 January 2027 (in 10 days)", "Logo deadline: By 1 January 2027 (by friday)"]],
    ["website and logo, logo by next week", "TBC", ["Logo deadline: TBC (by next week)"]],
    ["I need a logo by next week", "TBC", []],
    ["I need a website, I think in 2 weeks", "TBC", []],
  ])("%s", (message, whole, parts) => {
    const list = read(message);
    const lines = checklistText(list, [], [], deadlineFrom(list, [message], [today]), partDeadlines(list, [message], [today])).split("\n");
    expect(lines).toContain(`Deadline: ${whole}`);
    expect(lines.filter((line) => / deadline: /.test(line))).toEqual(parts);
    if (whole === "TBC") expect(questionsToShow(list).some(({ text }) => /date|When do you need/.test(text))).toBe(true);
  });
});
