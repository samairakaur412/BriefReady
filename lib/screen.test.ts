import { afterEach, describe, expect, test, vi } from "vitest";
import sample from "../fixtures/sample.json";
import { analyze } from "./analyzeClient";
import type { AnalyzeResponse } from "./schema";
import { add, briefFrom, checklistFrom, checklistText, questionsFrom, remove, reword, settle } from "./edits";
import { itemForQuestion, itemsInOrder, questionsText, segment } from "./screen";

vi.mock("server-only", () => ({}));
const { extractCandidates, modelsFromEnv, readCandidates } = await import("./gemini");

const data = sample as AnalyzeResponse;
const items = itemsInOrder(data);
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("the screen", () => {
  test("never changes the client's words, even where quotes overlap", () => {
    const pieces = segment(data.originalRequest, [...data.confirmed, ...data.unclear, ...data.blocked]);
    expect(pieces.map((p) => p.text).join("")).toBe(data.originalRequest);
  });
  test("lists items in the order the client said them, then the missing ones", () => {
    expect(items.map((i) => i.id)).toEqual(["item-6", "item-1", "item-2", "item-3", "item-7", "item-8", "item-9", "item-10", "item-11"]);
  });
  test("finds the item behind every question", () => {
    expect(data.questions.map((q) => itemForQuestion(q, items)?.id)).toEqual(["item-8", "item-9", "item-10", "item-11", "item-6", "item-7"]);
  });
  test("copies questions", () => {
    expect(questionsText(data.questions).split("\n")[0]).toBe("1. Please confirm: budget?");
  });
});

describe("editing", () => {
  test("changes nothing until the user does", () => {
    expect(questionsFrom(items)).toEqual(data.questions);
    expect(checklistFrom(items).map((row) => row.text)).toEqual(data.deliverables);
    expect(briefFrom(items)).not.toContain("me)");
  });
  test("a filled-in gap leaves the questions and is marked as the user's", () => {
    const next = settle(items, "item-8", " $900 ");
    expect(next.find((i) => i.id === "item-8")).toMatchObject({ claim: "Budget: $900", status: "confirmed", byUser: "decision" });
    expect(questionsFrom(next)).toHaveLength(data.questions.length - 1);
    expect(briefFrom(next)).toContain("- Budget: $900 (added by me)");
    expect(briefFrom(next)).not.toContain("Budget: TBC");
  });
  test("new wording keeps the label and the client's quote", () => {
    const next = reword(items, "item-2", "Menu page with prices");
    expect(next.find((i) => i.id === "item-2")).toMatchObject({ status: "confirmed", quote: "menu page", byUser: "wording" });
    expect(briefFrom(next)).toContain("- Menu page with prices (my wording)");
    // Rewording something unclear does not make it confirmed.
    expect(reword(items, "item-6", "Dark theme").find((i) => i.id === "item-6")?.status).toBe("unclear");
  });
  test("ticks stay with their item when others are added or removed", () => {
    const next = add(remove(items, "item-1"), "x", "Logo", "deliverable");
    expect(checklistText(checklistFrom(next), new Set(["item-3"]))).toBe("DELIVERABLES\n\n[ ] Menu page\n[x] Contact form\n[ ] Logo (added by me)");
  });
  test("empty text changes nothing", () => {
    expect(settle(items, "item-8", " ")).toBe(items);
    expect(reword(items, "item-1", "")).toBe(items);
    expect(add(items, "x", " ", "deliverable")).toBe(items);
  });
});

describe("asking our API", () => {
  const answer = (status: number, body: string) => vi.stubGlobal("fetch", async () => new Response(body, { status }));
  const ask = () => analyze("hello", new AbortController().signal);
  test("passes on results", async () => {
    answer(200, JSON.stringify(data));
    expect(await ask()).toEqual({ ok: true, data });
  });
  test.each([
    [502, '{"error":"The AI is not responding right now."}', "The AI is not responding right now. Your text is still here."],
    [429, "<html>", "Too many checks in one minute."],
    [500, "<html>", "couldn’t check this message"],
    [200, "{}", "couldn’t check this message"],
  ])("explains a %i answer", async (status, body, text) => {
    answer(status, body);
    expect(await ask()).toMatchObject({ ok: false, message: expect.stringContaining(text) });
  });
  test("explains a lost connection", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("failed"); });
    expect(await ask()).toMatchObject({ ok: false, message: expect.stringContaining("can’t be reached") });
  });
});

describe("Gemini", () => {
  test("fails clearly without a key instead of making up an answer", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(extractCandidates("hello")).rejects.toMatchObject({ name: "GeminiKeyMissing" });
  });
  test("reads model names from the settings", () => {
    expect(modelsFromEnv({ GEMINI_MODEL: "a", GEMINI_FALLBACK_MODELS: "b, a ,c" })).toEqual(["a", "b", "c"]);
    expect(modelsFromEnv({}).length).toBeGreaterThan(1);
  });
  test("refuses answers that are not a list", () => {
    for (const bad of [undefined, "", "sorry", "null", "{}", '{"candidates":1}']) expect(() => readCandidates(bad)).toThrow("GeminiBadAnswer");
    expect(readCandidates(JSON.stringify({ candidates: Array(50).fill({}) })).candidates).toHaveLength(40);
  });
});
