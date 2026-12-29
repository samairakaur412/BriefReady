import { describe, expect, test } from "vitest";
import requests from "../fixtures/requests.json";
import { analyzeGaps, findVagueTerms } from "./gapAnalysis";

// Checks our rules against messages that people labelled by hand.
describe("hand-labelled requests", () => {
  test.each(requests)("$message", ({ message, vague, missing }) => {
    expect(findVagueTerms(message).map((v) => message.slice(v.start, v.end))).toEqual(vague);
    expect(analyzeGaps(message, []).missing.map((m) => m.claim)).toEqual(missing);
  });
});