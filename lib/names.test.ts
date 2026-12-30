import { describe, expect, test } from "vitest";
import { detailsFrom } from "./edits";
import { analyzeGaps } from "./gapAnalysis";
import type { Candidate } from "./schema";

const vagueIn = (message: string, names: string[] = [], candidates: Candidate[] = []) =>
  analyzeGaps(message, candidates, names).unclear.map((i) => i.quote);
const missingIn = (message: string, names: string[] = []) =>
  analyzeGaps(message, [], names).missing.map((i) => i.claim);

describe("vague words inside names", () => {
  test("a name after 'called' is not a style", () => {
    expect(vagueIn("I need a logo for my brand called Modern.")).toEqual([]);
  });
  test("two capitals make a name", () => {
    expect(vagueIn("Need a website for Modern Bakery by 20 January.")).toEqual([]);
    expect(vagueIn("We are ASAP Couriers and need an app.")).toEqual([]);
  });
  test("a company called ASAP is not a deadline", () => {
    expect(missingIn("We are ASAP Couriers and need an app.")).toContain("Launch date");
  });
  test("the AI can point out a name our rules miss", () => {
    expect(vagueIn("my brand modern needs a logo")).toEqual(["modern"]);
    expect(vagueIn("my brand modern needs a logo", ["modern"])).toEqual([]);
  });
  test("a real wish is still found next to a name", () => {
    expect(vagueIn("Our shop is called Modern. We want a modern look.")).toEqual(["modern"]);
    expect(vagueIn("We run ASAP. Need it ASAP.", ["ASAP"])).toEqual(["ASAP"]);
  });
  test("capitals in a title are not a name", () => {
    expect(vagueIn("Modern Website Needed")).toEqual(["Modern"]);
    expect(vagueIn("NEED A MODERN WEBSITE ASAP")).toEqual(["MODERN", "ASAP"]);
    expect(vagueIn("Need it ASAP Thanks")).toEqual(["ASAP"]);
  });
  test("a name the AI made up changes nothing", () => {
    expect(vagueIn("Make it modern.", ["Modern Bakery"])).toEqual(["modern"]);
  });
  test("a claim about the named brand can be confirmed", () => {
    const r = analyzeGaps("I need a logo for Modern Bakery.", [
      { category: "deliverable", claim: "Logo for Modern Bakery", quote: "logo for Modern Bakery" },
    ]);
    expect(r.confirmed.map((i) => i.claim)).toEqual(["Logo for Modern Bakery"]);
  });
});

describe("the AI's view on vague wording", () => {
  const classy = (vague: boolean): Candidate => ({ category: "style", claim: "Classy look", quote: "classy look", vague });
  test("it can make a point unclear", () => {
    expect(vagueIn("I want a classy look.", [], [classy(true)])).toEqual(["classy look"]);
  });
  test("it can never make a vague word confirmed", () => {
    const modern: Candidate = { category: "style", claim: "Modern look", quote: "modern look", vague: false };
    expect(analyzeGaps("I want a modern look.", [modern]).confirmed).toEqual([]);
  });
});

describe("the same message pasted three times", () => {
  const once = "Build a modern bakery website with a menu page. Need it ASAP.";
  const candidates: Candidate[] = [
    { category: "deliverable", claim: "Menu page", quote: "menu page" },
    { category: "deliverable", claim: "a menu page", quote: "a menu page" },
    { category: "date", claim: "Need it ASAP", quote: "Need it ASAP" },
  ];
  test("gives the same result as pasting it once", () => {
    const labels = (message: string) => {
      const r = analyzeGaps(message, candidates);
      return [r.confirmed, r.unclear, r.missing].map((list) => list.map((i) => i.claim));
    };
    expect(labels([once, once, once].join("\n"))).toEqual(labels(once));
    expect(vagueIn([once, once, once].join("\n"), [], candidates)).toEqual(["Need it ASAP", "modern"]);
    expect(labels(once)[0]).toEqual(["Menu page"]);
  });
});

describe("a budget given in few words", () => {
  const show = (message: string, quote: string) => {
    const r = analyzeGaps(message, [{ category: "budget", claim: "Budget is 5k", quote }]);
    const items = [...r.confirmed, ...r.unclear, ...r.missing];
    return { missing: r.missing.map((i) => i.claim), budget: detailsFrom(items).find((d) => d.title === "Budget")?.value };
  };
  test("the checklist shows it when the quote is only the amount", () => {
    expect(show("I need a logo. Budget is 5k.", "5k").budget).toBe("Budget is 5k");
  });
  test("an amount without the word budget is not missing", () => {
    const { missing, budget } = show("I need a logo. I can pay 5k.", "5k");
    expect(missing).not.toContain("Budget");
    expect(budget).toBe("Budget is 5k");
  });
  test("a made-up amount leaves the budget missing", () => {
    expect(show("I need a logo.", "5k").missing).toContain("Budget");
  });
});
