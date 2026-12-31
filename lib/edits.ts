import { buildBrief } from "./briefGenerator";
import { buildChecklist } from "./checklist";
import { choose, isConflict, kindOf, settle } from "./conflicts";
import { analyzeGaps } from "./gapAnalysis";
import { buildQuestions } from "./questionnaire";
import type { AnalyzeResponse, Item, Status } from "./schema";
import { formatDisplayDate, localTodayISO, resolveDate, withDate } from "./dates";
import { findAmounts } from "./money";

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

/** What an unclear point is about. "Yes" says nothing alone, "AI reply: yes" does. Dates and budgets speak for themselves. */
function subjectOf({ category, claim, quote }: EditableItem): string | null {
  if (category === "date" || category === "budget") return null;
  return claim.endsWith(" needs a clear meaning") ? (quote ?? claim) : claim;
}

function decisionOf(item: EditableItem): string | null {
  if (item.status === "missing") return item.claim;
  const kind = kindOf(item);
  return kind === "budget" ? "Budget" : kind === "date" ? "Launch date" : subjectOf(item);
}

/** The user answers something unclear or missing. It counts as decided, but never as the client's words. */
export function answer(items: EditableItem[], id: string, text: string): EditableItem[] {
  const typed = text.trim();
  if (!typed) return items;
  const asked = items.find((item) => item.id === id);
  // "Two weeks from now" is worked out right away, counted from today
  const words = asked && (decisionOf(asked) === "Launch date" || asked.category === "date") ? withDate(typed) : typed;
  return replace(items, id, (item) => ({
    ...item,
    claim: item.status === "missing" ? `${item.claim}: ${words}` : (subjectOf(item) ? `${subjectOf(item)}: ${words}` : words),
    // Remembering what was asked keeps "8k from my boss and me" in the budget line
    decision: decisionOf(item) ?? item.decision,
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

const LIMITS = /\b(no|not|never|without|don['’]?t|avoid|only|must|prefers?|payments?|advance|contact|calls?|meetings?)\b/i;

/**
 * Something the user knows, typed in their own words. "Budget is 8k" answers the open budget question,
 * and "gallery page" is something to make, so both show up in the checklist too.
 */
export function addKnown(items: EditableItem[], id: string, text: string): { items: EditableItem[]; answers?: EditableItem } {
  const words = text.trim();
  if (!words) return { items };
  const open = items.find((item) => item.status === "missing" && (settles(item.claim, words) || (item.claim === "Budget" && findAmounts(words).length > 0)));
  if (open) return { items: answer(items, open.id, words), answers: open };
  const kind = findAmounts(words).length > 0 || /\bbudget\b/i.test(words) ? "budget" : settles("Launch date", words) ? "date" : null;
  const unsure = kind && items.find((item) => item.status === "unclear" && kindOf(item) === kind);
  if (unsure) return { items: answer(choose(items, unsure), unsure.id, words), answers: unsure };
  const responsible = settles("Who supplies the content", words) || settles("Who approves the finished work", words);
  return { items: add(items, id, kind === "date" ? withDate(words) : words, kind ?? (responsible ? "responsibility" : LIMITS.test(words) ? "constraint" : "deliverable")) };
}

export const remove = (items: EditableItem[], id: string) => items.filter((item) => item.id !== id);

// ---------- The client's reply ----------

/** Would these words settle this decision? Uses the same rules that found it missing. */
function settles(decision: string, words: string): boolean {
  return !analyzeGaps(`website. ${words}`, []).missing.some((item) => item.claim === decision);
}

/** Does this point settle the decision? The quote may be only "5k", so the category counts too. */
function covers(decision: string, item: EditableItem): boolean {
  if (item.settles === decision) return true;
  if (decision === "Launch date" && item.category === "date") return kindOf(item) === "date" || isYours(item);
  return settles(decision, item.quote ?? "") || (decision === "Budget" && item.category === "budget");
}

/** A reply such as "just common questions" only makes sense next to the point it answers. */
function inContext(item: Item, items: EditableItem[]): Item {
  const about = item.status === "confirmed" ? items.find(({ id, status }) => id === item.answers && status !== "confirmed") : undefined;
  if (!about) return item;
  if (about.status === "missing") return { ...item, settles: about.claim as Item["settles"] };
  const subject = subjectOf(about);
  if (!subject || item.claim.toLowerCase().includes(subject.toLowerCase())) return item;
  return { ...item, category: about.category, claim: `${subject}: ${item.claim}` };
}

/** Adds what the client said in a reply, and drops the gaps and vague points it clears up. */
export function applyReply(items: EditableItem[], reply: AnalyzeResponse, from: number, asked: (id: string) => string | undefined) {
  const known = new Set(items.filter((item) => item.status !== "missing").map((item) => item.claim.toLowerCase()));
  // "5k" again, after two different budgets, is the answer and not a repeat
  const settled = new Set(only(items, "confirmed").map((item) => item.claim.toLowerCase()));
  const fresh: EditableItem[] = [...reply.confirmed, ...reply.unclear]
    .filter((item) => !(item.status === "confirmed" ? settled : known).has(item.claim.toLowerCase()))
    .sort((a, b) => (a.evidenceStart ?? 0) - (b.evidenceStart ?? 0))
    .map((item) => ({ ...inContext(item, items), id: `reply-${from}-${item.id}`, from }));
  const answersIt = (item: EditableItem, other: EditableItem) => other.status === "confirmed" && other.answers === item.id;
  const cleared = (item: EditableItem) => {
    if (item.byUser || item.labelByUser) return false;
    if (fresh.some((other) => answersIt(item, other))) return true;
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
    const by = fresh.find((item) => answersIt(before, item)) ?? fresh.find((item) => (before.status === "missing" ? covers(before.claim, item) : item.status === "confirmed" && (kindOf(before) ? kindOf(item) === kindOf(before) : item.category === before.category)));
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

const GROUPS: Status[] = ["confirmed", "unclear", "missing", "blocked"];
/** What is settled first, then what is unclear, then what is missing. The order inside each group stays. */
export const inGroups = (items: EditableItem[]): EditableItem[] => GROUPS.flatMap((status) => only(items, status));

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

/** The client's deadline, worked out as a real date when they wrote something like "within 2 weeks". */
export type Deadline = { sentOn: string; resolvedISO: string | null; quote: string; item?: EditableItem; letter: number; hasConflict: boolean };

export function deadlineFrom(items: EditableItem[], letters: readonly string[], letterDates?: readonly string[]): Deadline {
  const dates = items.filter((item) => item.category === "date" && (item.status === "confirmed" || item.status === "unclear"));
  const [item] = dates;
  const letter = item?.from ?? 0;
  const sentOn = letterDates?.[letter] ?? localTodayISO();
  const message = letters[letter] ?? "";
  const quote = item?.quote ?? "";
  const sentence = item?.evidenceStart === undefined ? quote : message.slice(Math.max(0, item.evidenceStart - 80), (item.evidenceEnd ?? item.evidenceStart) + 80);
  const resolvedISO = quote && !item?.byUser ? resolveDate(quote, sentence, sentOn) : null;
  return { sentOn, resolvedISO, quote, item, letter, hasConflict: dates.length > 1 };
}

export function checklistText(items: EditableItem[], hidden: readonly string[], done: readonly string[], deadline?: Deadline): string {
  const date = deadline && !deadline.hasConflict && deadline.resolvedISO ? `${formatDisplayDate(deadline.resolvedISO)} (${deadline.quote})` : null;
  const rows = checklistFrom(items, hidden);
  return [
    "DELIVERABLES",
    "",
    ...(rows.length ? rows.map(({ id, text, yours }) => `[${done.includes(id) ? "x" : " "}] ${text}${yours ? " (added by me)" : ""}`) : ["Nothing confirmed yet"]),
    "",
    ...detailsFrom(items).map(({ title, value }) => `${title}: ${(title === "Deadline" ? date : null) ?? value ?? "TBC"}`),
  ].join("\n");
}
