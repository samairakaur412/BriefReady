import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { analyzeGaps } from "./gapAnalysis";
import { tryAI } from "./tryAI";

const good = { candidates: [], names: [] };
const noWait = vi.fn(async () => {});
beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.clearAllMocks());

test("a busy AI is asked again, up to three times", async () => {
  const ask = vi.fn().mockRejectedValueOnce(new Error("busy")).mockRejectedValueOnce(new Error("busy")).mockResolvedValue(good);
  expect(await tryAI(ask, noWait)).toEqual(good);
  expect(ask).toHaveBeenCalledTimes(3);
  expect(noWait).toHaveBeenCalledTimes(2);
});
test("it gives up after three tries", async () => {
  const ask = vi.fn().mockRejectedValue(new Error("busy"));
  expect(await tryAI(ask, noWait)).toBeNull();
  expect(ask).toHaveBeenCalledTimes(3);
});
test("a good answer is not asked for twice", async () => {
  const ask = vi.fn().mockResolvedValue(good);
  await tryAI(ask, noWait);
  expect(ask).toHaveBeenCalledTimes(1);
});
test("rules alone find gaps but never confirm anything", () => {
  const r = analyzeGaps("Build a modern website. Need it ASAP.", []);
  expect(r.confirmed).toEqual([]);
  expect(r.unclear.map((i) => i.quote)).toEqual(["modern", "ASAP"]);
});
test("a date word the AI found is not also asked about as missing", () => {
  const r = analyzeGaps("website chahiye, jaldi", [{ category: "date", claim: "Jaldi", quote: "jaldi", vague: true }]);
  expect(r.unclear.map((i) => i.claim)).toEqual(["Jaldi"]);
  expect(r.missing.map((i) => i.claim)).not.toContain("Launch date");
});
