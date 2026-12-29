import { describe, expect, test } from "vitest";
import { findQuote, verifyCandidate } from "./verifier";
import { analyzeGaps } from "./gapAnalysis";
import type { Candidate } from "./schema";

const check = (request: string, claim: string, quote: string, category: Candidate["category"] = "feature") =>
  verifyCandidate(request, { category, claim, quote }, "t1");

const BAKERY =
  "Build a modern bakery website with a menu page and contact form. Need it ASAP.";

describe("finding quotes", () => {
  test("ignores extra spaces and curly quotes, returns the original position", () => {
    const text = "We need  the\nowner\u2019s page";
    const found = findQuote(text, "the owner's page")!;
    expect(text.slice(found.start, found.end)).toBe("the\nowner\u2019s page");
  });
  test("does not match inside another word", () => {
    expect(findQuote("Please start now", "art")).toBeNull();
  });
});

describe("no quote, no claim", () => {
  test("exact feature is confirmed", () => {
    expect(check(BAKERY, "Contact form", "contact form").status).toBe("confirmed");
  });
  test("made-up quote is blocked", () => {
    expect(check(BAKERY, "Online payments", "accept payments").status).toBe("blocked");
  });
  test("empty quote is blocked", () => {
    expect(check(BAKERY, "Login", "").status).toBe("blocked");
  });
  test("invented number is blocked", () => {
    expect(check(BAKERY, "Five pages", "bakery website").status).toBe("blocked");
  });
  test("real quote with extra invented feature is not confirmed", () => {
    expect(check(BAKERY, "Bakery website with online ordering", "bakery website").status).toBe("unclear");
  });
});

describe("pitch example", () => {
  const PITCH = "Build a modern website quickly";
  test("a website is confirmed, modern and quickly are unclear", () => {
    expect(check(PITCH, "Website", "modern website").status).toBe("confirmed");
    const result = analyzeGaps(PITCH, []);
    expect(result.unclear.map((i) => i.quote)).toEqual(["modern", "quickly"]);
  });
  test("a general word needs support too", () => {
    expect(check(BAKERY, "Website", "contact form").status).not.toBe("confirmed");
  });
});

describe("numbers and dates", () => {
  test("20k and 20,000 are the same", () => {
    expect(check("Budget is 20k.", "Budget is 20,000", "Budget is 20k", "budget").status).toBe("confirmed");
  });
  test("a changed date is blocked", () => {
    expect(check("Launch by 15 January.", "Launch by 20 January", "by 15 January", "date").status).toBe("blocked");
  });
  test("a correct date is confirmed", () => {
    expect(check("Launch by 15 January.", "Launch by 15 January", "Launch by 15 January", "date").status).toBe("confirmed");
  });
});

describe("yes, no and maybe", () => {
  test("'No login' never becomes a login requirement", () => {
    expect(check("A menu page. No login needed.", "Login", "login").status).not.toBe("confirmed");
    expect(check("Login is not needed.", "Login", "Login").status).not.toBe("confirmed");
  });
  test("'No login' stays confirmed as a no", () => {
    expect(check("A menu page. No login needed.", "No login needed", "No login needed", "constraint").status).toBe("confirmed");
  });
  test("a 'no' in another part of the sentence does not matter", () => {
    expect(check("We don't have a logo, but need a contact form.", "Contact form", "contact form").status).toBe("confirmed");
  });
  test("maybe is unclear", () => {
    expect(check("Maybe add a blog.", "Blog", "blog").status).toBe("unclear");
  });
});

describe("whole request", () => {
  const result = analyzeGaps(BAKERY, [
    { category: "deliverable", claim: "Bakery website", quote: "bakery website" },
    { category: "feature", claim: "Menu page", quote: "menu page" },
    { category: "feature", claim: "Contact form", quote: "contact form" },
    { category: "date", claim: "Finish in seven days", quote: "in seven days" },
  ]);
  test("three things confirmed", () => {
    expect(result.confirmed.map((i) => i.claim)).toEqual(["Bakery website", "Menu page", "Contact form"]);
  });
  test("modern and ASAP flagged even though the AI missed them", () => {
    expect(result.unclear.map((i) => i.quote)).toEqual(["modern", "ASAP"]);
  });
  test("undecided things are missing, without a quote", () => {
    expect(result.missing.map((i) => i.claim)).toEqual([
      "Budget", "Who supplies the content", "Full list of pages", "Who approves the finished work",
    ]);
    expect(result.missing.every((i) => i.quote === undefined)).toBe(true);
  });
  test("the guess is blocked", () => {
    expect(result.blocked).toHaveLength(1);
  });
});

describe("my own cases", () => {
  test("a gym page the client asked for is confirmed", () => {
    expect(check("I need a gym website with a timetable page.", "Timetable page", "timetable page").status).toBe("confirmed");
  });
  test("a price the client never said is blocked", () => {
    expect(check("I need a gym website.", "Budget of 10,000", "gym website", "budget").status).toBe("blocked");
  });
  test("if possible means unclear", () => {
    expect(check("Add a photo gallery if possible.", "Photo gallery", "photo gallery").status).toBe("unclear");
  });
});