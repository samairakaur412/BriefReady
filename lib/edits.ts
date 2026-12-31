import { buildBrief } from "./briefGenerator";
import { buildChecklist } from "./checklist";
import { choose, isConflict, kindOf, settle } from "./conflicts";
import { analyzeGaps } from "./gapAnalysis";
import { buildQuestions } from "./questionnaire";
import type { AnalyzeResponse, Item, Status } from "./schema";

/**
 * An item on the screen. The extra fields keep the user's words apart from the client's.
 * byUser: "wording" = the client said it, the user reworded it. "decision" = the user decided or added it.
 */
export type EditableItem = Item & {
  byUser?: "wording" | "decision";
  labelByUser?: boolean;
  decision?: string; // the missing decision this answers, such as "Budget"
  from?: number; // 0 or empty = the first message, 1 = the first reply, and so on
};

export const isYours = (item: EditableItem) => item.byUser === "decision";
export const isSettled = (item: EditableItem) => item.status === "confirmed";
const only = (items: EditableItem[], status: Status) => items.filter((item) => item.status === status);
const replace = (items: EditableItem[], id: string, change: (item: EditableItem) => EditableItem) =>
  items.map((item) => (item.id === id ? change(item) : item));

// ---------- What the user can change ----------

/** New words for an item. The client's quote and the label stay as they are. */
export function reword(items: EditableItem[], id: string, text: string): EditableItem[] {
  const claim = text.trim();
  if (!claim) return items;
  return replace(items, id, (item) => (item.claim === claim ? item : { ...item, claim, byUser: item.byUser ?? "wording" }));
}

/** The user answers something unclear or missing. It counts as decided, but never as the client's words. */
export function answer(items: EditableItem[], id: string, text: string): EditableItem[] {
  const words = text.trim();
  if (!words) return items;
  return replace(items, id, (item) => ({
    ...item,
    claim: item.status === "missing" ? `${item.claim}: ${words}` : words,
    ...(item.status === "missing" ? { decision: item.claim } : {}),
    status: "confirmed",
    reason: "Decided by you, not the client.",
    byUser: "decision",
  }));
}

export function relabel(items: EditableItem[], id: string, status: "confirmed" | "unclear"): EditableItem[] {
  const chosen = items.find((item) => item.id === id);
  const left = chosen && status === "confirmed" ? choose(items, chosen) : items;
  return replace(left, id, (item) => (item.status === status ? item : { ...item, status, labelByUser: true, reason: "Label set by you." }));
}

export function add(items: EditableItem[], id: string, text: string, category: Item["category"]): EditableItem[] {
  const claim = text.trim();
  if (!claim) return items;
  return [...items, { id, category, claim, status: "confirmed", reason: "Added by you, not the client.", byUser: "decision" }];
}

export const remove = (items: EditableItem[], id: string) => items.filter((item) => item.id !== id);

// ---------- The client's reply ----------

/** Would these words settle this decision? Uses the same rules that found it missing. */
function settles(decision: string, words: string): boolean {
  return !analyzeGaps(`website. ${words}`, []).missing.some((item) => item.claim === decision);
}

/** Does this point settle the decision? The quote may be only "5k", so the category counts too. */
function covers(decision: string, { category, quote }: EditableItem): boolean {
  return settles(decision, quote ?? "") || (decision === "Budget" && category === "budget");
}

/** Adds what the client said in a reply, and drops the gaps and vague points it clears up. */
export function applyReply(items: EditableItem[], reply: AnalyzeResponse, from: number, asked: (id: string) => string | undefined) {
  const known = new Set(items.filter((item) => item.status !== "missing").map((item) => item.claim.toLowerCase()));
  const fresh: EditableItem[] = [...reply.confirmed, ...reply.unclear]
    .filter((item) => !known.has(item.claim.toLowerCase()))
    .sort((a, b) => (a.evidenceStart ?? 0) - (b.evidenceStart ?? 0))
    .map((item) => ({ ...item, id: `reply-${from}-${item.id}`, from }));
  const cleared = (item: EditableItem) => {
    if (item.byUser || item.labelByUser) return false;
    if (item.status === "missing") return fresh.some((other) => covers(item.claim, other));
    // A new date or budget answers "ASAP" and an earlier disagreement
    const kind = kindOf(item);
    if (kind && item.status === "unclear") return fresh.some((other) => other.status === "confirmed" && kindOf(other) === kind);
    return item.status === "unclear" && ["date", "budget", "style"].includes(item.category) &&
      fresh.some((other) => other.status === "confirmed" && other.category === item.category);
  };
  const kept = items.filter((item) => !cleared(item));
  const gaps = only(kept, "missing");
  const next = settle([...kept.filter((item) => !gaps.includes(item)), ...fresh, ...gaps]);
  const agreed = (id: string) => next.some((item) => item.id === id && !isConflict(item));
  const answered: Answered[] = items.filter((item) => !kept.includes(item)).flatMap((before) => {
    const by = fresh.find((item) => (before.status === "missing" ? covers(before.claim, item) : item.status === "confirmed" && (kindOf(before) ? kindOf(item) === kindOf(before) : item.category === before.category)));
    const question = asked(before.id);
    return by && question && agreed(by.id) ? [{ question, before, itemId: by.id }] : [];
  });
  return { items: next, changed: fresh.map(({ id }) => id), answered };
}

export function replyText(found: number, answered: number): string {
  if (found === 0) return "Reply added, but it settled nothing new. You can answer the questions yourself.";
  return `Reply added: ${answered} ${answered === 1 ? "question" : "questions"} answered, ${found} ${found === 1 ? "point" : "points"} from the client.`;
}

// ---------- Answered questions ----------

/** A question that has been answered: the item as it was when asked, and the item that answers it now. */
export type Answered = { question: string; before: EditableItem; itemId: string };
export type ShownAnswer = { id: string; question: string; answer: string; byClient: boolean };

/** Read from the items, so an answer edited on its card is right here too. Gone with its item if that is removed. */
export function answersToShow(answered: readonly Answered[], items: EditableItem[]): ShownAnswer[] {
  return answered.flatMap(({ question, before, itemId }) => {
    const item = items.find(({ id }) => id === itemId);
    if (!item) return [];
    const byClient = !isYours(item);
    const answer = byClient ? (item.quote ?? item.claim) : item.decision ? item.claim.replace(`${item.decision}: `, "") : item.claim;
    return [{ id: before.id, question, answer, byClient }];
  });
}

/** Puts the question back. The client's own words stay in the brief, the user's answer goes. */
export const askAgain = (items: EditableItem[], { before, itemId }: Answered): EditableItem[] =>
  before.id === itemId ? replace(items, itemId, () => before) : [...items, before];

// ---------- What comes out ----------

/** The brief says which words are the user's, so a client reading it is never told they said them. */
function marked(item: EditableItem): Item {
  const note = isYours(item) ? "added by me" : item.labelByUser && item.status === "confirmed" ? "confirmed by me" : item.byUser ? "my wording" : null;
  return note ? { ...item, claim: `${item.claim} (${note})` } : item;
}

export function briefFrom(items: EditableItem[]): string {
  const copy = items.map(marked);
  return buildBrief(only(copy, "confirmed"), only(copy, "unclear"), only(copy, "missing"));
}

export const questionsFrom = (items: EditableItem[]) => buildQuestions(only(items, "unclear"), only(items, "missing"));

export type Row = { id: string; text: string; yours: boolean };

/** buildChecklist decides what belongs. Asking it one item at a time keeps each tick with its item. */
export const checklistFrom = (items: EditableItem[], hidden: readonly string[] = []): Row[] =>
  only(items, "confirmed")
    .filter(({ id }) => !hidden.includes(id))
    .flatMap((item) => buildChecklist([item]).map((text) => ({ id: item.id, text, yours: isYours(item) })));

const DETAILS = [
  ["Pages", "Full list of pages"],
  ["Deadline", "Launch date"],
  ["Budget", "Budget"],
  ["Text and pictures", "Who supplies the content"],
  ["Final approval", "Who approves the finished work"],
] as const;

/** The decisions every job needs. A null value means nobody has settled it yet. */
export type Detail = { title: string; value: string | null };

export function detailsFrom(items: EditableItem[]): Detail[] {
  return DETAILS.flatMap(([title, decision]): Detail[] => {
    const kind = decision === "Launch date" ? "date" : decision === "Budget" ? "budget" : null;
    // Two answers that disagree: neither goes in until someone chooses
    if (kind && items.some((item) => isConflict(item) && kindOf(item) === kind)) return [{ title, value: null }];
    const yours = items.find((item) => item.decision === decision);
    if (yours) return [{ title, value: yours.claim.replace(`${decision}: `, "") }];
    const said = items.find((item) => kind && item.status === "confirmed" && kindOf(item) === kind) ??
      items.find((item) => item.status === "confirmed" && covers(decision, item));
    if (said) return [{ title, value: said.claim }];
    // Only websites need a list of pages.
    if (title === "Pages" && !items.some((item) => item.claim === decision)) return [];
    return [{ title, value: null }];
  });
}

export function checklistText(items: EditableItem[], hidden: readonly string[], done: readonly string[]): string {
  const rows = checklistFrom(items, hidden);
  return [
    "DELIVERABLES",
    "",
    ...(rows.length ? rows.map(({ id, text, yours }) => `[${done.includes(id) ? "x" : " "}] ${text}${yours ? " (added by me)" : ""}`) : ["Nothing confirmed yet"]),
    "",
    ...detailsFrom(items).map(({ title, value }) => `${title}: ${value ?? "TBC"}`),
  ].join("\n");
}

/**
 * Sets or replaces the single user-picked deadline ("Launch date") in `items`.
 * Replaces any existing user-picked deadline, or the unclear/missing "Launch date" it answers.
 */
export function pickDeadline(items: readonly EditableItem[], formattedDate: string): EditableItem[] {
  const claim = `Launch date: ${formattedDate}`;
  const filtered = items.filter((item) => !(item.category === "date" && item.status === "unclear"));
  const existingIdx = filtered.findIndex(
    (item) =>
      (item.category === "decision" && item.claim === "Launch date") ||
      (item.byUser === "decision" && item.decision === "Launch date"),
  );

  if (existingIdx !== -1) {
    return filtered.map((item, idx) =>
      idx === existingIdx
        ? {
            ...item,
            claim,
            status: "confirmed",
            byUser: "decision",
            decision: "Launch date",
            reason: "Added by you.",
          }
        : item,
    );
  }

  return [
    ...filtered,
    {
      id: `user-date-${Date.now()}`,
      category: "decision",
      claim,
      status: "confirmed",
      reason: "Added by you.",
      byUser: "decision",
      decision: "Launch date",
    },
  ];
}

/**
 * Shared project deadline selector used by `detailsFrom()` and `BriefReady.tsx`.
 * If a user-picked deadline exists, it wins with no conflict.
 * If there is only one date item and at most one deliverable, it is treated as the project deadline.
 */
export function projectDeadline(items: readonly EditableItem[]): {
  primary: EditableItem | undefined;
  hasConflict: boolean;
} {
  const userPicked = items.find((i) => i.byUser === "decision" && i.decision === "Launch date");
  if (userPicked) return { primary: userPicked, hasConflict: false };

  const allDates = items.filter(
    (i) => i.category === "date" && (i.status === "confirmed" || i.status === "unclear"),
  );
  const projectDates = allDates.filter((i) => kindOf(i) === "date");
  if (projectDates.length > 0) {
    return { primary: projectDates[0], hasConflict: projectDates.length > 1 };
  }

  const deliverables = items.filter((i) => i.category === "deliverable" && i.status !== "blocked");
  if (allDates.length === 1 && deliverables.length <= 1) {
    return { primary: allDates[0], hasConflict: false };
  }

  return { primary: undefined, hasConflict: false };
}
