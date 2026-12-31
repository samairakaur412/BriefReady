import { afterEach, describe, expect, test, vi } from "vitest";
import sample from "../fixtures/sample.json";
import { analyze } from "./analyzeClient";
import type { AnalyzeResponse } from "./schema";
import { add, answer, answersToShow, applyReply, askAgain, briefFrom, checklistFrom, checklistText, detailsFrom, questionsFrom, relabel, remove, reword } from "./edits";
import { checkSampleReply, SAMPLE_REPLY } from "./sampleReply";
import { itemsInOrder, questionsText, questionsToShow, segment } from "./screen";
import { summaryText } from "./summary";
import { loadWork, saveWork, type SavedWork } from "./storage";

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
    expect(questionsToShow(items).map((q) => q.itemId)).toEqual(["item-8", "item-9", "item-10", "item-11", "item-6", "item-7"]);
  });
  test("copies questions", () => {
    expect(questionsText(questionsToShow(items)).split("\n")[0]).toBe("1. What is your budget for this?");
  });
});

describe("editing", () => {
  test("changes nothing until the user does", () => {
    expect(questionsFrom(items)).toEqual(data.questions);
    expect(checklistFrom(items).map((row) => row.text)).toEqual(data.deliverables);
    expect(briefFrom(items)).not.toContain("me)");
  });
  test("a filled-in gap leaves the questions and is marked as the user's", () => {
    const next = answer(items, "item-8", " $900 ");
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
    expect(checklistText(next, ["item-2"], ["item-3"])).toContain("DELIVERABLES\n\n[x] Contact form\n[ ] Logo (added by me)\n\nPages: TBC");
  });
  test("empty text changes nothing", () => {
    expect(answer(items, "item-8", " ")).toBe(items);
    expect(reword(items, "item-1", "")).toBe(items);
    expect(add(items, "x", " ", "deliverable")).toBe(items);
  });
});

describe("the client's reply", () => {
  const asked = (id: string) => questionsToShow(items).find((q) => q.itemId === id)?.text;
  const { items: next, changed, answered } = applyReply(items, checkSampleReply(), 1, asked);
  test("clears the gaps it answers and keeps the one it doesn't", () => {
    expect(next.filter((i) => i.status === "missing").map((i) => i.claim)).toEqual(["Who supplies the content"]);
    expect(answered).toHaveLength(4); // pages, budget, approval and "ASAP"
    expect(next.some((i) => i.quote === "modern")).toBe(true);
  });
  test("its items quote the reply exactly", () => {
    const fresh = next.filter((i) => changed.includes(i.id));
    expect(fresh.length).toBeGreaterThan(3);
    for (const i of fresh) expect(SAMPLE_REPLY.slice(i.evidenceStart, i.evidenceEnd)).toBe(i.quote);
    expect(fresh.find((i) => i.claim === "Online cake orders")?.status).toBe("unclear");
  });
  test("never overwrites what the user decided", () => {
    const mine = answer(items, "item-8", "$500");
    expect(applyReply(mine, checkSampleReply(), 1, asked).items.some((i) => i.claim === "Budget: $500")).toBe(true);
  });
  test("fills in the details", () => {
    expect(detailsFrom(items).every(({ value }) => value === null)).toBe(true);
    expect(Object.fromEntries(detailsFrom(next).map(({ title, value }) => [title, value]))).toEqual({
      Pages: "5 pages", Deadline: "Live by 14 February", Budget: "Budget is $900", "Text and pictures": null, "Final approval": "Sister Anu gives the final approval",
    });
    expect(detailsFrom(answer(items, "item-8", "$500"))[2]).toEqual({ title: "Budget", value: "$500" });
  });
  test("answered questions show who answered, and can be asked again", () => {
    const budget = answersToShow(answered, next).find((a) => a.question === "What is your budget for this?");
    expect(budget).toMatchObject({ answer: "budget is $900", byClient: true });
    const before = items.find((i) => i.id === "item-8")!;
    const mine = { question: "What is your budget for this?", before, itemId: before.id };
    const settled = answer(items, before.id, "$500");
    expect(answersToShow([mine], settled)).toEqual([{ id: "item-8", question: mine.question, answer: "$500", byClient: false }]);
    expect(askAgain(settled, mine)).toEqual(items);
    expect(answersToShow([mine], remove(settled, before.id))).toEqual([]);
  });
  test("a label the user changed is marked when copied", () => {
    expect(briefFrom(relabel(items, "item-6", "confirmed"))).toContain("(confirmed by me)");
  });
});

describe("saving", () => {
  const memory = () => { const m = new Map<string, string>(); return { m, store: () => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }) }; };
  const work: SavedWork = { draft: "x", replyDraft: null, result: { letters: [data.originalRequest], isSample: true, items, blocked: data.blocked, done: ["item-1"], hidden: [], edited: true, answered: [] } };
  test("gives back exactly what was saved, and clears when empty", () => {
    const { m, store } = memory();
    expect(saveWork(work, store)).toBe(true);
    expect(loadWork(store)).toEqual(work);
    saveWork({ draft: "", replyDraft: null, result: null }, store);
    expect(m.size).toBe(0);
  });
  test("ignores damaged work, changed quotes and blocked storage", () => {
    const { m, store } = memory();
    saveWork(work, store);
    const [[key, raw]] = [...m];
    for (const bad of ["{", "[]", raw.replace("Build a modern", "Changed words ")]) { m.set(key, bad); expect(loadWork(store)).toBeNull(); }
    const blocked = () => { throw new Error("blocked"); };
    expect(loadWork(blocked)).toBeNull();
    expect(saveWork(work, blocked)).toBe(false);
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

describe("the summary", () => {
  test("says what is wanted and what is open, from the checked items only", () => {
    expect(summaryText(items)).toBe("The client wants: bakery website, menu page and contact form. Before you start, clear up what “modern” and “ASAP” mean, and settle the budget, who supplies the content, the full list of pages and who approves the finished work.");
  });
  test("marks the user's own words and says when all is settled", () => {
    const mine = add([], "x", "Logo", "deliverable");
    expect(summaryText(mine)).toBe("The client wants: logo (added by you). Everything is settled, so you can start.");
    expect(summaryText([])).toContain("hasn’t confirmed anything");
  });
});
