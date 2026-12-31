import { findVagueTerms } from "./gapAnalysis";
import type { Item } from "./schema";
import { contentWords, numbersAndDates } from "./verifier";

/**
 * A project has one deadline and one budget. If the client gives two, neither is confirmed:
 * we ask which one is right instead of choosing for them.
 */
export type Kind = "date" | "budget";
type Point = Item & { byUser?: "wording" | "decision"; labelByUser?: boolean; decision?: string };

const REASON = {
  date: "The client gave different dates. Ask which one is right.",
  budget: "The client gave different budgets. Ask which one is right.",
};
const NOT_YOURS = "This is different from your answer. Ask which one is right.";
const DECISION: Record<string, Kind> = { "Launch date": "date", Budget: "budget" };

// Words that say nothing about which thing a date or budget belongs to
const GENERAL = new Set(
  ("ready done finish finished complete completed deliver delivered delivery final due before within until till latest " +
    "week weeks day days month months end next this rupees rupee rs inr usd dollar dollars euros pounds around about max maximum " +
    "total upto up price amount cost pay than more less only january february march april may june july august september october " +
    "november december jan feb mar apr jun jul aug sept sep oct nov dec monday tuesday wednesday thursday friday saturday sunday today tomorrow now from after fortnight time one two three four five six seven eight nine ten eleven twelve k lakh lakhs " +
    "boss manager partner client said says told add adds adding have has got own extra ill im sat sun mon tue tues wed thu thur thurs fri")
    .split(" "),
);
const MONTH_OR_DAY = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\w+day|today|tomorrow|tonight)$/;

/** The words that carry the value: the client's quote, or what the user typed. */
const wordsOf = (item: Point) =>
  item.byUser ? item.claim.replace(/^(Launch date|Budget): /, "") : (item.quote ?? item.claim);
const valueOf = (item: Point) => numbersAndDates(wordsOf(item));

/** Is this the project's own date or budget? "Logo by 5 January" is about the logo, so it is not. */
export function kindOf(item: Point): Kind | null {
  if (item.status === "missing" || item.status === "blocked" || item.part) return null;
  if (item.decision) return DECISION[item.decision] ?? null;
  // The AI read the whole message, so it can tell "boss said 5k" from "logo for 5k". The amount must be there.
  if (item.settles === "Budget" && valueOf(item).length > 0) return "budget";
  const vagueDate = findVagueTerms(item.quote ?? "").some((v) => v.category === "date");
  const about = contentWords(item.claim).filter((word) => !GENERAL.has(word));
  if (about.length > 0 && !(vagueDate && item.category === "date")) return null;
  if (item.category === "date" || item.category === "budget") return item.category;
  return vagueDate || valueOf(item).some((v) => MONTH_OR_DAY.test(v)) ? "date" : null;
}

export const isConflict = (item: Point) =>
  item.status === "unclear" && (item.reason === REASON.date || item.reason === REASON.budget || item.reason === NOT_YOURS);

/** "2 Jan" and "2 January 2027" agree. "2 Jan" and "1 Feb" do not. */
function agree(a: Point, b: Point) {
  const [x, y] = [valueOf(a), valueOf(b)];
  return x.every((v) => y.includes(v)) || y.every((v) => x.includes(v));
}

/** Marks dates or budgets that disagree, and drops "ASAP" once there is a real date. */
export function settle<T extends Point>(items: T[]): T[] {
  let next = items;
  for (const kind of ["date", "budget"] as const) {
    const firm = next.filter((i) => kindOf(i) === kind && valueOf(i).length > 0 && (i.status === "confirmed" || isConflict(i) || i.settles === "Budget"));
    if (firm.length === 0) continue;
    next = next.filter((i) => !(i.status === "unclear" && !i.byUser && !i.labelByUser && kindOf(i) === kind && valueOf(i).length === 0));
    const decided = firm.find((i) => i.byUser === "decision" || i.labelByUser);
    const clash = new Set(firm.filter((i) => i !== decided && firm.some((other) => !agree(i, other))));
    next = next.map((i) =>
      clash.has(i) ? { ...i, status: "unclear" as const, reason: decided ? NOT_YOURS : REASON[kind] } : i,
    );
  }
  return next;
}

/** Once one of them is chosen, the others are no longer needed. */
export function choose<T extends Point>(items: T[], chosen: T): T[] {
  if (!isConflict(chosen)) return items;
  const kind = kindOf(chosen);
  return items.filter((i) => i.id === chosen.id || kindOf(i) !== kind || valueOf(i).length === 0);
}

/** One question for the whole disagreement. Null for every item after the first. */
export function conflictQuestion(item: Point, items: Point[]): { text: string; reason: string } | null {
  const kind = kindOf(item);
  const sides = items.filter((i) => kindOf(i) === kind && isConflict(i));
  if (sides[0]?.id !== item.id) return null;
  const name = kind === "budget" ? "budget" : "date";
  const quotes = [...new Set(sides.map((i) => `“${wordsOf(i)}”`))];
  const yours = items.find((i) => kindOf(i) === kind && i.byUser === "decision");
  const asked = sides.find((i) => i.ask)?.ask;
  const text = yours
    ? `I have the ${name} as ${wordsOf(yours)}, but you wrote ${quotes.join(" and ")}. Which one is right?`
    : asked
    ? asked
    : quotes.length > 2 && kind === "budget"
      ? `You mentioned ${quotes.slice(0, -1).join(", ")} and ${quotes.at(-1)}. What is the total budget for this project?`
    : quotes.length > 1
      ? `You mentioned ${quotes.slice(0, -1).join(", ")} and ${quotes.at(-1)}. Which ${name} is right?`
      : `You wrote ${quotes[0]}. Is that the right ${name}?`;
  return { text, reason: kind === "budget" ? "Which options fit, before you plan them." : "When to start, and whether the date is realistic." };
}
