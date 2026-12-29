import { buildBrief } from "./briefGenerator";
import { buildChecklist } from "./checklist";
import { buildQuestions } from "./questionnaire";
import type { Item } from "./schema";

/**
 * An item on the screen. `byUser` keeps the user's words apart from the client's:
 * "wording" = the client said it, the user reworded it. "decision" = the user decided or added it.
 */
export type EditableItem = Item & { byUser?: "wording" | "decision" };

export const isYours = (item: EditableItem) => item.byUser === "decision";

const replace = (items: EditableItem[], id: string, change: (item: EditableItem) => EditableItem) =>
  items.map((item) => (item.id === id ? change(item) : item));

/** New words for an item. The client's quote and the label stay as they are. */
export function reword(items: EditableItem[], id: string, text: string): EditableItem[] {
  const claim = text.trim();
  if (!claim) return items;
  return replace(items, id, (item) => (item.claim === claim ? item : { ...item, claim, byUser: item.byUser ?? "wording" }));
}

/** The user settles something unclear or missing. It counts as decided, but never as the client's words. */
export function settle(items: EditableItem[], id: string, answer: string): EditableItem[] {
  if (!answer.trim()) return items;
  return replace(items, id, (item) => ({
    ...item,
    claim: item.status === "missing" ? `${item.claim}: ${answer.trim()}` : answer.trim(),
    status: "confirmed",
    reason: "Decided by you, not the client.",
    byUser: "decision",
  }));
}

export function add(items: EditableItem[], id: string, text: string, category: Item["category"]): EditableItem[] {
  const claim = text.trim();
  if (!claim) return items;
  return [...items, { id, category, claim, status: "confirmed", reason: "Added by you, not the client.", byUser: "decision" }];
}

export const remove = (items: EditableItem[], id: string) => items.filter((item) => item.id !== id);

/** The brief says which words are the user's, so a client reading it is never told they said them. */
function marked(item: EditableItem): Item {
  if (!item.byUser) return item;
  return { ...item, claim: `${item.claim} ${item.byUser === "decision" ? "(added by me)" : "(my wording)"}` };
}

const only = (items: EditableItem[], status: Item["status"]) => items.filter((item) => item.status === status);

export function briefFrom(items: EditableItem[]): string {
  const copy = items.map(marked);
  return buildBrief(only(copy, "confirmed"), only(copy, "unclear"), only(copy, "missing"));
}

export const questionsFrom = (items: EditableItem[]) => buildQuestions(only(items, "unclear"), only(items, "missing"));

export type Row = { id: string; text: string; yours: boolean };

/** buildChecklist decides what belongs. Asking it one item at a time keeps each tick with its item. */
export const checklistFrom = (items: EditableItem[]): Row[] =>
  only(items, "confirmed").flatMap((item) => buildChecklist([item]).map((text) => ({ id: item.id, text, yours: isYours(item) })));

export const checklistText = (rows: Row[], done: ReadonlySet<string>) =>
  ["DELIVERABLES", "", ...(rows.length ? rows.map(({ id, text, yours }) => `[${done.has(id) ? "x" : " "}] ${text}${yours ? " (added by me)" : ""}`) : ["Nothing confirmed yet"])].join("\n");
