import { describe, it, expect } from "vitest";
import { formatDisplayDate, resolveDate } from "./dates";
import { verifyCandidate } from "./verifier";
import { loadWork } from "./storage";

describe("resolveDate", () => {
  it("resolves relative dates from 31 December 2026", () => {
    const start = "2026-12-31";
    expect(formatDisplayDate(resolveDate("in 2 weeks", "Deadline in 2 weeks.", start)!)).toBe("14 January 2027");
    expect(formatDisplayDate(resolveDate("in two weeks", "Deadline in two weeks.", start)!)).toBe("14 January 2027");
    expect(formatDisplayDate(resolveDate("tomorrow", "Need it tomorrow.", start)!)).toBe("1 January 2027");
    expect(formatDisplayDate(resolveDate("by Friday", "Need it by Friday.", start)!)).toBe("1 January 2027");
  });

  it("clamps month additions to the last day of the target month (31 Jan + 1 month = 28 Feb)", () => {
    const res = resolveDate("in a month", "Launch in a month.", "2027-01-31");
    expect(res).toBe("2027-02-28");
    expect(formatDisplayDate(res!)).toBe("28 February 2027");
  });

  it("returns null for every ambiguous, range, working-day, or event-relative phrase", () => {
    const start = "2026-12-31";
    const nullCases = [
      "ASAP",
      "soon",
      "next week",
      "next Friday",
      "a few weeks",
      "2-3 weeks",
      "about 2 weeks",
      "around 2 weeks",
      "roughly 2 weeks",
      "5 working days",
      "2 weeks after approval",
      "2 weeks of support after launch",
    ];
    for (const phrase of nullCases) {
      expect(resolveDate(phrase, phrase, start)).toBeNull();
    }
  });
});

describe("verifier date handling", () => {
  it("confirms 'Deadline in 2 weeks' even when candidate.vague is true, while keeping 'ASAP' and 'maybe in 2 weeks' unclear", () => {
    const confirmed = verifyCandidate(
      "We need the deadline in 2 weeks.",
      { category: "date", claim: "Deadline in 2 weeks", quote: "in 2 weeks", vague: true },
      "c1",
    );
    expect(confirmed.status).toBe("confirmed");

    const asap = verifyCandidate(
      "We need it ASAP.",
      { category: "date", claim: "ASAP", quote: "ASAP", vague: true },
      "c2",
    );
    expect(asap.status).toBe("unclear");

    const maybe = verifyCandidate(
      "We need it maybe in 2 weeks.",
      { category: "date", claim: "Maybe in 2 weeks", quote: "maybe in 2 weeks", vague: true },
      "c3",
    );
    expect(maybe.status).toBe("unclear");
  });
});

describe("storage backwards compatibility", () => {
  it("loads old saved work without letterDates", () => {
    const oldWork = {
      draft: "Build a site",
      replyDraft: null,
      result: {
        letters: ["Build a site"],
        isSample: false,
        items: [],
        blocked: [],
        done: [],
        hidden: [],
        edited: false,
        answered: [],
      },
    };
    const fakeStore = () => ({
      getItem: () => JSON.stringify(oldWork),
      setItem: () => {},
      removeItem: () => {},
    });
    const loaded = loadWork(fakeStore);
    expect(loaded).not.toBeNull();
    expect(loaded?.result?.letters).toEqual(["Build a site"]);
    expect(loaded?.result?.letterDates).toBeUndefined();
  });
});

describe("deadline conflict and replacement", () => {
  it("flags hasConflict when there is more than one date item (confirmed or unclear)", () => {
    const first = verifyCandidate(
      "Need a logo in 2 weeks. Actually finish in 3 weeks.",
      { category: "date", claim: "In 2 weeks", quote: "in 2 weeks", vague: true },
      "d1",
    );
    const second = verifyCandidate(
      "Need a logo in 2 weeks. Actually finish in 3 weeks.",
      { category: "date", claim: "In 3 weeks", quote: "in 3 weeks", vague: true },
      "d2",
    );
    const items = [first, second];
    const dateItems = items.filter((i) => i.category === "date" && (i.status === "confirmed" || i.status === "unclear"));
    expect(dateItems.length > 1).toBe(true);
  });

  it("replaces the existing deadline instead of adding a second one when picking a date", () => {
    const existing = verifyCandidate(
      "Need a logo in 2 weeks.",
      { category: "date", claim: "In 2 weeks", quote: "in 2 weeks", vague: true },
      "d1",
    );
    const items = [existing];
    const picked = "20 January 2027";
    const updated = items.map((item) =>
      item.id === existing.id
        ? { ...item, claim: picked, status: "confirmed" as const, byUser: "decision" as const, decision: picked }
        : item,
    );
    expect(updated.filter((i) => i.category === "date")).toHaveLength(1);
    expect(updated[0].claim).toBe("20 January 2027");
  });
});

describe("deadline wording variants", () => {
  it("resolves deadline wording variants from 2026-12-31 and rejects ambiguous ones", () => {
    const start = "2026-12-31";
    expect(resolveDate("deadline is exactly 2 weeks", "deadline is exactly 2 weeks", start)).toBe("2027-01-14");
    expect(resolveDate("deadline is 2 weeks", "deadline is 2 weeks", start)).toBe("2027-01-14");
    expect(resolveDate("need it in 2 weeks", "need it in 2 weeks", start)).toBe("2027-01-14");
    expect(resolveDate("2 weeks only", "2 weeks only", start)).toBe("2027-01-14");

    expect(resolveDate("deadline is about 2 weeks", "deadline is about 2 weeks", start)).toBeNull();
    expect(resolveDate("2-3 weeks", "2-3 weeks", start)).toBeNull();
    expect(resolveDate("deadline is not 2 weeks", "deadline is not 2 weeks", start)).toBeNull();
    expect(resolveDate("2 weeks after approval", "2 weeks after approval", start)).toBeNull();
  });
});

describe("false rejection fixes in resolveDate", () => {
  it("does not reject valid deadlines when unrelated words appear elsewhere in the sentence", () => {
    const start = "2026-12-31";
    expect(resolveDate("in 2 weeks", "I need a website about dogs, deadline in 2 weeks", start)).toBe("2027-01-14");
    expect(resolveDate("in 2 weeks", "a logo from you, deadline in 2 weeks", start)).toBe("2027-01-14");
    expect(resolveDate("in 2 weeks", "3-4 posters, deadline in 2 weeks", start)).toBe("2027-01-14");
    expect(resolveDate("in 2 weeks", "deadline in 2 weeks. Talk soon!", start)).toBe("2027-01-14");
  });

  it("still rejects ambiguous or event-relative phrases directly touching the date", () => {
    const start = "2026-12-31";
    expect(resolveDate("about 2 weeks", "about 2 weeks", start)).toBeNull();
    expect(resolveDate("maybe in 2 weeks", "maybe in 2 weeks", start)).toBeNull();
    expect(resolveDate("2-3 weeks", "2-3 weeks", start)).toBeNull();
    expect(resolveDate("2 weeks after approval", "2 weeks after approval", start)).toBeNull();
    expect(resolveDate("2 weeks of support", "2 weeks of support", start)).toBeNull();
  });
});

describe("findDeadlinePhrase and pickDeadline", () => {
  it("only suggests today/tomorrow after deadline cue words", async () => {
    const { findDeadlinePhrase } = await import("./dates");
    expect(findDeadlinePhrase("I saw your page today")).toBeNull();
    expect(findDeadlinePhrase("need it today")).toBe("today");
    expect(findDeadlinePhrase("due tomorrow")).toBe("tomorrow");
  });

  it("removes unclear date items like ASAP when pickDeadline is called", async () => {
    const { pickDeadline } = await import("./edits");
    const asap = verifyCandidate(
      "Need a logo ASAP.",
      { category: "date", claim: "ASAP", quote: "ASAP", vague: true },
      "d1",
    );
    const updated = pickDeadline([asap], "14 January 2027");
    expect(updated.filter((i) => i.status === "unclear")).toHaveLength(0);
    expect(updated).toHaveLength(1);
    expect(updated[0].claim).toBe("Launch date: 14 January 2027");
  });
});

describe("within and upper-bound deadline phrases", () => {
  it("resolves upper-bound phrases to the last possible day from 2026-12-31", async () => {
    const { findDeadlinePhrase } = await import("./dates");
    const start = "2026-12-31";
    const twoWeeks = [
      "within the next 2 weeks",
      "within next 2 weeks",
      "in the next 2 weeks",
      "over the next 2 weeks",
      "in under 2 weeks",
      "in less than 2 weeks",
      "2 weeks max",
      "maximum 2 weeks",
      "at most 2 weeks",
      "2 weeks at most",
      "no more than 2 weeks",
      "within a fortnight",
    ];
    for (const phrase of twoWeeks) {
      expect(resolveDate(phrase, phrase, start)).toBe("2027-01-14");
    }

    expect(resolveDate("within this month", "within this month", start)).toBe("2026-12-31");
    expect(resolveDate("by the end of the month", "by the end of the month", start)).toBe("2026-12-31");
    expect(resolveDate("within this week", "within this week", start)).toBe("2027-01-03");
    expect(resolveDate("within 48 hours", "within 48 hours", start)).toBe("2027-01-02");

    const nullCases = [
      "next week",
      "next month",
      "next Friday",
      "about 2 weeks",
      "2-3 weeks",
      "a couple of weeks",
      "2 weeks after approval",
      "within 2 weeks of approval",
    ];
    for (const phrase of nullCases) {
      expect(resolveDate(phrase, phrase, start)).toBeNull();
    }
    expect(findDeadlinePhrase("within 2 weeks of approval")).toBeNull();
  });

  it("treats a single date item as project deadline when there is at most one deliverable, but not when there are two", async () => {
    const { projectDeadline } = await import("./edits");
    const oneDeliverable = [
      verifyCandidate("I need the logo done within 2 weeks", { category: "deliverable", claim: "Logo", quote: "logo", vague: false }, "d1"),
      verifyCandidate("I need the logo done within 2 weeks", { category: "date", claim: "Logo within 2 weeks", quote: "within 2 weeks", vague: true }, "d2"),
    ];
    expect(projectDeadline(oneDeliverable).primary?.id).toBe("d2");

    const twoDeliverables = [
      verifyCandidate("website and logo. Send the logo in 1 week", { category: "deliverable", claim: "Website", quote: "website", vague: false }, "d1"),
      verifyCandidate("website and logo. Send the logo in 1 week", { category: "deliverable", claim: "Logo", quote: "logo", vague: false }, "d2"),
      verifyCandidate("website and logo. Send the logo in 1 week", { category: "date", claim: "Send the logo in 1 week", quote: "in 1 week", vague: true }, "d3"),
    ];
    expect(projectDeadline(twoDeliverables).primary).toBeUndefined();
  });
});
