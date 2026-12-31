import { conflictQuestion, isConflict } from "./conflicts";
import { questionsFrom, type EditableItem } from "./edits";
import { buildQuestions } from "./questionnaire";
import { NOT_SURE_ALL } from "./gapAnalysis";
import type { AnalyzeResponse, Item, Question } from "./schema";

export type Segment = {
  text: string;
  start: number;
  ids: string[]; // items whose quote covers this piece, empty for ordinary text
};

/** Cuts the message where quotes start and end, so overlapping quotes can all be marked. */
export function segment(message: string, items: Item[]): Segment[] {
  const quotes = items.flatMap(({ id, evidenceStart: start, evidenceEnd: end }) =>
    start === undefined || end === undefined ? [] : [{ id, start, end }],
  );
  const cuts = [...new Set([0, message.length, ...quotes.flatMap((q) => [q.start, q.end])])].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, i) => {
    const end = cuts[i + 1];
    return { text: message.slice(start, end), start, ids: quotes.filter((q) => q.start <= start && end <= q.end).map((q) => q.id) };
  });
}

/** What the client said in the order they said it, then what they left out. Blocked items are shown apart. */
export function itemsInOrder({ confirmed, unclear, missing }: AnalyzeResponse): Item[] {
  const said = [...confirmed, ...unclear].sort((a, b) => (a.evidenceStart ?? 0) - (b.evidenceStart ?? 0));
  return [...said, ...missing];
}

// ---------- Questions ----------

/** How a person would ask, and what the answer decides. */
const MISSING: Record<string, [ask: string, why: string]> = {
  "Launch date": ["What date does this need to be ready?", "When to start, and whether the date is realistic."],
  Budget: ["What is your budget for this?", "Which options fit, before you plan them."],
  "Who supplies the content": ["Who will provide the text and pictures, and when?", "Whether you wait for text and pictures, or charge to make them."],
  "Full list of pages": ["How many pages do you need in total, and what are they?", "How much there is to make, which sets the price and the time."],
  "Who approves the finished work": ["Who gives the final approval on the finished work?", "When the job counts as finished, and who can say so."],
};
const UNCLEAR: Partial<Record<Item["category"], (quote: string) => [ask: string, why: string]>> = {
  date: (quote) => [`You wrote “${quote}”. What exact date do you need it by?`, "When to start, and whether the date is realistic."],
  style: (quote) => [`You wrote “${quote}”. Can you send two or three examples you like?`, "Which design direction to take first."],
  budget: (quote) => [`You wrote “${quote}”. What amount do you have in mind?`, "Which options fit, before you plan them."],
};

/** The other kinds. The point itself decides how to ask. */
function askAbout(item: Item): [ask: string, why: string] | undefined {
  const quote = (item.quote ?? "").replace(/\s+/g, " ").trim();
  if (!quote) return undefined;
  if (item.reason === "The client sounds unsure about this." && item.category === "date") return [`You wrote “${quote}”. Is that date fixed? If not, what exact date do you need${item.part ? ` the ${item.part}` : " it"} by?`, "When to start, and whether the date is realistic."];
  if (item.reason === "The client sounds unsure about this.") return [`You wrote “${quote}”. Should this be included or left out?`, "Whether to plan and price it."];
  if (item.reason === NOT_SURE_ALL) return [`You wrote “${quote}”. Is that the total budget for this project?`, "Which options fit, before you plan them."];
  if (/^\W*(etc)\W*$/i.test(quote)) return ["You ended a list with “etc”. What else should be on it?", "How much there is to make."];
  if (/\ba few\b/i.test(quote)) return [`You wrote “${quote}”. How many exactly?`, "How much there is to make."];
  if (item.category === "date" && / is (a \w+day|not a real date)\.$/.test(item.reason)) return [`You wrote “${quote}”, but ${item.reason.replace(/\.$/, "")}. Which date is right?`, "When to start, and whether the date is realistic."];
  if (item.part && item.category === "date") return [`You wrote “${quote}”. What exact date do you need the ${item.part} by?`, "What to make first, and whether the date is realistic."];
  if (UNCLEAR[item.category]) return UNCLEAR[item.category]?.(quote);
  if (item.category === "feature") return [`You asked for “${quote}”. What should it do for the person using it?`, "How it should work, and how long it takes to build."];
  if (item.category === "deliverable") return [`You asked for “${quote}”. What should it include?`, "How much there is to make."];
  if (item.category === "responsibility") return [`You wrote “${quote}”. Who will do this, and by when?`, "Who is waiting for whom."];
  return [`You wrote “${quote}”. What does that mean for this project?`, "What to plan for."];
}

export type AskedQuestion = Question & { itemId?: string };

/**
 * buildQuestions decides what to ask and in which order. Its general sentences are put in more
 * natural words here. Any other sentence it writes is shown exactly as it is.
 */
export function questionsToShow(items: EditableItem[]): AskedQuestion[] {
  // Budgets that disagree share one question, so they must not use up the places of other questions
  const all = questionsFrom(items.filter((item) => !isConflict(item) || conflictQuestion(item, items)));
  const once = all.filter((question, i) => all.findIndex((other) => other.text === question.text) === i);
  return once.flatMap((question) => {
    const item = items.find((one) => buildQuestions(one.status === "unclear" ? [one] : [], one.status === "missing" ? [one] : [])[0]?.text === question.text);
    if (!item) return question;
    if (isConflict(item)) {
      const ask = conflictQuestion(item, items);
      return ask ? { ...question, ...ask, itemId: item.id } : [];
    }
    const general = question.text.startsWith("Please confirm:") || question.text.endsWith("Can you be more specific?");
    const early = items.filter((one) => one.part && one.category === "date" && one.status === "confirmed");
    const usual: [ask: string, why: string] | undefined =
      item.status === "missing" && item.claim === "Launch date" && early.length > 0
        ? [`You need the ${early.map((one) => `${one.part} “${one.quote}”`).join(", the ").replace(/, the (?!.*, the )/, " and the ")}. When do you need everything else?`, MISSING[item.claim][1]]
        : item.status === "missing" ? MISSING[item.claim] : askAbout(item);
    const natural = usual && item.ask ? [item.ask, usual[1]] : usual;
    return general && natural ? { ...question, text: natural[0], reason: natural[1], itemId: item.id } : { ...question, itemId: item.id };
  });
}

export const questionsText = (questions: Question[]) => questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n");
