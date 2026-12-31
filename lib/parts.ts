import type { Candidate, Item } from "./schema";
import { DATE_WORDS } from "./dateWords";

/**
 * Finds out what a date is for. In "I need a website. I also need a logo within 1 week", the week is
 * for the logo, so it must not become the deadline of the whole project.
 */

/** The date of the main thing is the date of the project. */
const MAIN = /\b(?:web ?site|site|app|online (?:store|shop)|web ?store|e-?commerce|platform|software|project)\b/i;
const WHOLE = /\b(?:everything|all of (?:it|this|them)|whole|entire|complete project|project|both|launch|go live|be live)\b/i;
const SENTENCE_END = /[.!?\n;]+(?=\s|$)/g;

type Thing = { name: string; start: number; end: number };

const nameOf = (claim: string) => claim.replace(/\s+/g, " ").trim().replace(/^(?:an?|the|my|our|one|also)\s+/i, "");
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The start and end of the sentence around these words. */
function sentenceAround(text: string, start: number, end: number): [number, number] {
  let from = 0;
  for (const m of text.matchAll(SENTENCE_END)) {
    if (m.index < start) from = m.index + m[0].length;
    if (m.index >= end) return [from, m.index];
  }
  return [from, text.length];
}

export function markParts(message: string, items: Item[], candidates: readonly Candidate[] = []) {
  const live = items.filter((item) => item.status !== "blocked" && item.quote);
  const things: Thing[] = live
    .filter(({ category }) => category === "deliverable" || category === "feature")
    // "A logo within 1 week" may be one quote: the thing is the logo
    .map((item) => ({ name: nameOf(item.claim.replace(DATE_WORDS(), " ")), start: item.evidenceStart!, end: item.evidenceEnd! }))
    .filter(({ name }) => name !== "");
  addDatesInsideThings(message, items, things);

  const dates = items
    .filter((item) => item.category === "date" && item.status !== "blocked" && item.evidenceStart !== undefined)
    .sort((a, b) => a.evidenceStart! - b.evidenceStart!);
  for (const [i, item] of dates.entries()) {
    const [from, to] = sentenceAround(message, item.evidenceStart!, item.evidenceEnd!);
    // Another date in the same sentence belongs to something else
    const start = Math.max(from, dates[i - 1]?.evidenceEnd ?? 0);
    const end = Math.min(to, dates[i + 1]?.evidenceStart ?? to);
    const near = (a: number, b: number) =>
      things.filter(({ name, start: s, end: e }) =>
        (s < b && e > a) || (name.split(" ").length <= 3 && new RegExp(`\\b${escape(name)}\\b`, "i").test(message.slice(a, b))));
    const before = near(start, item.evidenceEnd!);
    const about = before.length > 0 ? before : near(item.evidenceEnd!, end);
    const said = message.slice(start, Math.max(item.evidenceEnd!, before.length > 0 ? 0 : end));
    let names = [...new Set(about.map(({ name }) => name))];

    if (names.length === 0) {
      // The words alone don't say it, but the AI may know from the rest of the message
      const part = candidates.find(({ quote, claim }) => quote === item.quote && claim === item.claim)?.part?.trim() ?? "";
      const thing = part && things.find(({ name }) => name.toLowerCase() === nameOf(part).toLowerCase());
      if (thing) names = [thing.name];
    }
    const others = things.filter(({ name }) => !names.includes(name));
    if (names.length === 0 || names.some((name) => MAIN.test(name)) || others.length === 0 || WHOLE.test(said)) continue;

    item.part = names.join(" and ");
    delete item.settles;
    const words = (item.quote ?? item.claim).replace(/\s+/g, " ").trim();
    if (!names.every((name) => item.claim.toLowerCase().includes(name.toLowerCase()))) item.claim = `${item.part} ${words}`;
  }
}

/** When a date is inside the quote of a thing to make, it still needs its own place in the brief. */
function addDatesInsideThings(message: string, items: Item[], things: Thing[]) {
  for (const { start, end } of things) {
    for (const m of message.slice(start, end).matchAll(DATE_WORDS())) {
      const at = start + m.index;
      const covered = items.some((item) => item.category === "date" && item.evidenceStart !== undefined && item.evidenceStart < at + m[0].length && item.evidenceEnd! > at);
      if (covered) continue;
      items.push({
        id: `item-${items.length + 1}`, category: "date", claim: m[0].replace(/\s+/g, " "), status: "confirmed",
        reason: "Found in the client's exact words.", quote: m[0], evidenceStart: at, evidenceEnd: at + m[0].length,
      });
    }
  }
}
