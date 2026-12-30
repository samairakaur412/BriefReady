import { isYours, type EditableItem } from "./edits";

/**
 * What BriefReady understood, in a few lines. It is put together from the checked points,
 * not written by the AI, so it can't say anything the brief doesn't.
 */
export type SummaryLine = { title: string; text: string };

const LIMIT = 6;
const small = (text: string) => (/^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);

function list(items: EditableItem[]): string {
  const shown = items.slice(0, LIMIT).map((item) => `${item.claim}${isYours(item) ? " (added by you)" : ""}`);
  return shown.join(", ") + (items.length > LIMIT ? `, and ${items.length - LIMIT} more` : "");
}

export function summarize(items: EditableItem[]): SummaryLine[] {
  const confirmed = items.filter((i) => i.status === "confirmed");
  const make = (i: EditableItem) => i.category === "deliverable" || i.category === "feature";
  const missing = items.filter((i) => i.status === "missing");
  return [
    { title: "They want", text: list(confirmed.filter(make)) || "Nothing confirmed yet" },
    { title: "They also said", text: list(confirmed.filter((i) => !make(i))) },
    { title: "Still unclear", text: list(items.filter((i) => i.status === "unclear")).replaceAll(" needs a clear meaning", "") },
    { title: "Not decided yet", text: missing.map((i) => small(i.claim)).join(", ") },
  ].filter(({ text }) => text !== "");
}

const unique = (words: string[]) => [...new Set(words)];

function sentenceList(words: string[], limit = 5): string {
  const shown = words.length > limit ? [...words.slice(0, limit), `${words.length - limit} more`] : words;
  return shown.length < 2 ? (shown[0] ?? "") : `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
}

/** The same points as sentences. Built from the checked brief too, so it can't add anything. */
export function summaryText(items: EditableItem[]): string {
  const say = (item: EditableItem) => `${small(item.claim)}${isYours(item) ? " (added by you)" : ""}`;
  const confirmed = items.filter((i) => i.status === "confirmed");
  const make = confirmed.filter((i) => i.category === "deliverable" || i.category === "feature");
  const other = confirmed.filter((i) => !make.includes(i));
  const unclear = unique(items.filter((i) => i.status === "unclear").map((i) => (i.quote ? `“${i.quote.replace(/\s+/g, " ").trim()}”` : small(i.claim))));
  const missing = items.filter((i) => i.status === "missing").map((i) => small(i.claim).replace(/^(?!who )/, "the "));
  const open = [
    unclear.length > 0 && `clear up what ${sentenceList(unclear)} ${unclear.length === 1 ? "means" : "mean"}`,
    missing.length > 0 && `settle ${sentenceList(missing)}`,
  ].filter(Boolean).join(", and ");
  return [
    make.length > 0 ? `The client wants: ${sentenceList(make.map(say))}.` : "The client hasn’t confirmed anything to make yet.",
    other.length > 0 && `Also agreed: ${sentenceList(other.map(say))}.`,
    open ? `Before you start, ${open}.` : "Everything is settled, so you can start.",
  ].filter(Boolean).join(" ");
}
