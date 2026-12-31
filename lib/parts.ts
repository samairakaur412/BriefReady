import type { Candidate, Item } from "./schema";
import { isExactDate } from "./dates";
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

export function markParts(message: string, items: Item[], candidates: readonly Candidate[] = []): boolean {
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
  const found = dates.map((item, i) => {
    const [from, to] = sentenceAround(message, item.evidenceStart!, item.evidenceEnd!);
    // Another date in the same sentence belongs to something else
    const start = Math.max(from, dates[i - 1]?.evidenceEnd ?? 0);
    const end = Math.min(to, dates[i + 1]?.evidenceStart ?? to);
    const near = (a: number, b: number) =>
      things.filter(({ name, start: s, end: e }) =>
        (s < b && e > a) || (name.split(" ").length <= 3 && new RegExp(`\\b${escape(name)}\\b`, "i").test(message.slice(a, b))));
    // "Website and logo, logo by friday": a thing named again next to the date is the one it is for
    const last = Math.max(start, ...[...message.slice(start, item.evidenceStart!).matchAll(/,|\b(?:and|but)\b/gi)].map((m) => start + m.index + m[0].length));
    const again = near(last, item.evidenceEnd!).filter(({ name }) => new RegExp(`\\b${escape(name)}\\b`, "i").test(message.slice(from, last)));
    const before = again.length > 0 ? again : near(start, item.evidenceEnd!);
    const saidBefore = message.slice(start, item.evidenceEnd!);
    // "The project in 1 month and the logo in 1 week": the words before the date win
    const about = before.length > 0 || WHOLE.test(saidBefore) ? before : near(item.evidenceEnd!, end);
    const said = before.length > 0 ? saidBefore : message.slice(start, end);
    let names = [...new Set(about.map(({ name }) => name))];
    if (names.length === 0 && !WHOLE.test(saidBefore)) {
      // The words alone don't say it, but the AI may know from the rest of the message
      const part = candidates.find(({ quote, part }) => part && quote === item.quote)?.part?.trim() ?? "";
      const thing = part && things.find(({ name }) => name.toLowerCase() === nameOf(part).toLowerCase());
      if (thing) names = [thing.name];
    }
    return { item, names, whole: WHOLE.test(said), start };
  });

  const projectHasDate = found.some(({ names, whole }) => names.length === 0 && whole);
  for (const { item, names, whole, start } of found) {
    if (names.length === 0 || whole) continue;
    // The website's date is the project's date, unless the project has one of its own
    if (names.some((name) => MAIN.test(name)) && !projectHasDate) continue;
    const elsewhere = message.slice(0, start) + message.slice(item.evidenceEnd!);
    if (things.every(({ name }) => names.includes(name)) && !projectHasDate && !/\bproject\b/i.test(elsewhere)) continue;

    item.part = names.join(" and ");
    delete item.settles;
    const words = (item.quote ?? item.claim).replace(/\s+/g, " ").trim();
    if (!names.every((name) => item.claim.toLowerCase().includes(name.toLowerCase()))) item.claim = `${item.part} ${words}`;
  }

  // Everything has its own date, so nothing is left to ask: the last one is when the job is done
  const dated = new Set(found.flatMap(({ item, names }) => (item.part ? names : [])));
  return things.length > 1 && things.every(({ name }) => dated.has(name));
}

/** When a date is inside the quote of a thing to make, it still needs its own place in the brief. */
function addDatesInsideThings(message: string, items: Item[], things: Thing[]) {
  for (const { start, end } of things) {
    for (const m of message.slice(start, end).matchAll(DATE_WORDS())) {
      const at = start + m.index;
      const covered = items.some((item) => item.category === "date" && item.evidenceStart !== undefined && item.evidenceStart < at + m[0].length && item.evidenceEnd! > at);
      if (covered) continue;
      items.push({
        id: `item-${items.length + 1}`, category: "date", claim: m[0].replace(/\s+/g, " "),
        ...(isExactDate(m[0], m[0]) ? { status: "confirmed", reason: "Found in the client's exact words." } : { status: "unclear", reason: "This is not an exact date." }), quote: m[0], evidenceStart: at, evidenceEnd: at + m[0].length,
      });
    }
  }
}
