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
