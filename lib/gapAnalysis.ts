import { kindOf, settle } from "./conflicts";
import { findAmounts, isRange } from "./money";
import type { Candidate, Item } from "./schema";
import { localTodayISO, resolveDate } from "./dates";
import { markParts } from "./parts";
import { hideNames } from "./names";
import { numbersAndDates, safeQuestion, verifyCandidate } from "./verifier";

// ---------- Vague words ----------

const VAGUE: { term: string; category: Item["category"]; ask: string }[] = [
  { term: "as soon as possible", category: "date", ask: "No exact date given." },
  { term: "asap", category: "date", ask: "No exact date given." },
  { term: "urgently", category: "date", ask: "No exact date given." },
  { term: "urgent", category: "date", ask: "No exact date given." },
  { term: "quickly", category: "date", ask: "No exact date given." },
  { term: "soon", category: "date", ask: "No exact date given." },
  { term: "fast", category: "date", ask: "No exact date given." },
  { term: "modern", category: "style", ask: "Modern can mean many styles." },
  { term: "simple", category: "style", ask: "Simple is not defined." },
  { term: "clean", category: "style", ask: "Clean is not defined." },
  { term: "professional", category: "style", ask: "Professional is not defined." },
  { term: "nice", category: "style", ask: "Nice is not defined." },
  { term: "attractive", category: "style", ask: "Attractive is not defined." },
  { term: "premium", category: "style", ask: "Premium can mean many styles." },
  { term: "user-friendly", category: "constraint", ask: "User-friendly is not measurable." },
  { term: "user friendly", category: "constraint", ask: "User-friendly is not measurable." },
  { term: "affordable", category: "budget", ask: "No amount given." },
  { term: "cheap", category: "budget", ask: "No amount given." },
  { term: "low budget", category: "budget", ask: "No amount given." },
  { term: "a few", category: "constraint", ask: "No exact number given." },
  { term: "etc", category: "constraint", ask: "The list is not finished." },
];

export function findVagueTerms(text: string) {
  const found: { term: string; category: Item["category"]; ask: string; start: number; end: number }[] = [];
  for (const entry of VAGUE) {
    for (const m of text.matchAll(new RegExp(`\\b${entry.term}\\b`, "gi"))) {
      const start = m.index;
      const end = start + m[0].length;
      if (!found.some((f) => start < f.end && end > f.start)) {
        found.push({ ...entry, start, end });
      }
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

// ---------- Decisions every project needs ----------

const DECISIONS: { claim: string; settledBy: RegExp; onlyIf?: RegExp }[] = [
  {
    claim: "Launch date",
    settledBy:
      /\b(deadline|due|asap|as soon as possible|soon|quickly|fast|urgent(ly)?|today|tomorrow|(mon|tues|wednes|thurs|fri|satur|sun)day|within \w+ (day|week|month)s?|in \w+ (day|week|month)s?|\w+ (day|week|month)s? from now|(next|this) (week|month|year))\b|\b\d{1,2}(st|nd|rd|th)?\s+(of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d/i,
  },
  {
    claim: "Budget",
    settledBy: /\b(budget|cheap|affordable|rs\.?|inr|usd|rupees|dollars|lakhs?)\b|[₹$€£]\s*\d/i,
  },
  {
    claim: "Who supplies the content",
    settledBy:
      // The thing must be named, so "I will give 5k" is not about photos
      /\b(?:(?:i|we|you|they|client|ill)(?:['’]ll| will| can| have)?|will|can)\s+(\w+\s+)?(send|provide|supply|share|write|give)s?\b[^.!?\n]{0,60}\b(content|text|words|copy|writing|writeups?|pics?|pictures?|photos?|images?|videos?|logos?|materials?|details|info|information|data|menu|files|assets|everything|it|them|all)\b/i,
  },
  {
    claim: "Full list of pages",
    settledBy: /\b(\d+|two|three|four|five|six|seven|eight|nine|ten|one|single)[\s-]+pages?\b/i,
    onlyIf: /\b(website|site|web ?page|landing page)\b/i,
  },
  {
    claim: "Who approves the finished work",
    settledBy: /\b(approv\w+|sign[\s-]?off|final (say|call|decision|ok)|(will|can|must|should|to) (finali[sz]e|decide))\b/i,
  },
];

/** Do these words settle this decision? */
export const settlesDecision = (decision: string, words: string) => DECISIONS.some((d) => d.claim === decision && d.settledBy.test(words));

function findMissing(request: string): Omit<Item, "id">[] {
  return DECISIONS.filter(
    (d) => (!d.onlyIf || d.onlyIf.test(request)) && !d.settledBy.test(request),
  ).map((d) => ({
    category: "decision",
    claim: d.claim,
    status: "missing",
    reason: "The client's message does not say this.",
  }));
}

// ---------- Put everything together ----------

// "A menu page" and "menu page." are the same point
const sameClaim = (claim: string) =>
  claim.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/^\s*(a|an|the)\s+/, "").trim();

/**
 * People often name more than one amount: "I have 10k, but my boss said 5k". If the AI lists only
 * the first, the brief would confirm the wrong budget, so every amount it skipped is added here.
 */
function addSkippedAmounts(request: string, text: string, items: Item[]) {
  const amounts = findAmounts(text);
  const live = items.filter((i) => i.status !== "blocked" && i.evidenceStart !== undefined);
  const covering = ({ start, end }: { start: number; end: number }) =>
    live.filter((i) => i.evidenceStart! <= start && end <= i.evidenceEnd!);
  for (const [n, amount] of amounts.entries()) {
    const inside = covering(amount);
    for (const item of inside) {
      // "Boss said 5k" is about the budget, whatever the AI called it
      if (item.category === "constraint" || item.category === "responsibility") Object.assign(item, { category: "budget", settles: "Budget" });
    }
    const before = amounts[n - 1];
    const after = amounts[n + 1];
    const partOfRange = (before && isRange(text.slice(before.end, amount.start))) || (after && isRange(text.slice(amount.end, after.start)));
    const startsRange = after && isRange(text.slice(amount.end, after.start));
    if (inside.length > 0 || (partOfRange && !startsRange)) continue;
    const { start, end } = startsRange ? { start: amount.start, end: after.end } : amount.clause;
    // The same amount said twice is still one budget
    const value = numbersAndDates(text.slice(amount.start, amount.end))[0];
    if (items.some((i) => kindOf(i) === "budget" && numbersAndDates(i.quote ?? "").includes(value))) continue;
    const quote = request.slice(start, end);
    items.push({
      id: `item-${items.length + 1}`,
      category: "budget",
      claim: quote.replace(/\s+/g, " "),
      status: "unclear",
      quote,
      reason: NOT_SURE_ALL,
      evidenceStart: start,
      evidenceEnd: end,
      settles: "Budget",
    });
  }
}

export const NOT_SURE_ALL = "This may not be the whole budget.";

type Extra = { earlier?: string; open?: readonly { id: string }[] };

export function analyzeGaps(request: string, candidates: Candidate[], names: readonly string[] = [], { earlier = "", open = [] }: Extra = {}) {
  const text = hideNames(request, names); // same length, so positions match the original
  const items: Item[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const key = sameClaim(candidate.claim);
    if (seen.has(key)) continue; // the AI sometimes repeats itself
    seen.add(key);
    const item = verifyCandidate(request, candidate, `item-${items.length + 1}`, names);
        // "Modern Bakery" is only a name, so it is never a style or a deadline, whatever the AI called it
    const words = item.quote ?? "";
    const onlyName = /^x+$/.test(text.slice(item.evidenceStart, item.evidenceEnd)) && findVagueTerms(words).length > 0;
    if (onlyName && (item.category === "style" || item.category === "date")) continue;
    const answers = candidate.answers === undefined ? undefined : open[candidate.answers - 1]?.id;
    if (answers && item.status !== "blocked") item.answers = answers;
    const ask = item.status === "unclear" ? safeQuestion(candidate.question, `${earlier}\n${request}`) : undefined;
    if (ask) item.ask = ask;
    // Two vague points from the same words, such as "Simple app" and "Simple", are one point
    const repeated = items.some(
      (i) => i.status === "unclear" && i.reason === item.reason && item.reason.startsWith("This wording") &&
        i.quote?.toLowerCase() === item.quote?.toLowerCase(),
    );
    if (!repeated) items.push(item);
  }

  addSkippedAmounts(request, text, items);

  // "Within 1 week" is a date, whatever the AI called it
  for (const item of items) {
    if (item.category === "constraint" && item.quote && /^\W*(?:in|within|by)\b/i.test(item.quote) && resolveDate(item.quote, item.quote, localTodayISO())) item.category = "date";
  }
  const allDated = markParts(request, items, candidates);

  // Our own word list runs even if the AI forgot a vague word.
  // Each word is asked about once, however often the client repeats it.
  for (const v of findVagueTerms(text)) {
    const alreadyShown = items.some((i) => {
      if (i.status !== "unclear") return false;
      const terms = new Set(findVagueTerms(text.slice(i.evidenceStart, i.evidenceEnd)).map((t) => t.term));
      return terms.has(v.term) && (terms.size === 1 || i.category === v.category);
    });
    if (alreadyShown) continue;
    const quote = request.slice(v.start, v.end);
    items.push({
      id: `item-${items.length + 1}`,
      category: v.category,
      claim: `"${quote}" needs a clear meaning`,
      status: "unclear",
      quote,
      reason: v.ask,
      evidenceStart: v.start,
      evidenceEnd: v.end,
    });
  }

  // "I can pay 5k" is a budget even without the word budget
  const hasBudget = items.some((i) => i.category === "budget" && i.status !== "blocked");
  // "jaldi" is about the date even though our English list does not know it
  const hasDate = items.some((i) => i.category === "date" && i.status !== "blocked" && !i.part);
  // "A logo within 1 week" says nothing about when the whole job is due
  let whole = text;
  for (const { part, evidenceStart = 0, evidenceEnd = 0 } of items) {
    if (part) whole = whole.slice(0, evidenceStart) + " ".repeat(evidenceEnd - evidenceStart) + whole.slice(evidenceEnd);
  }
  for (const missing of findMissing(whole)) {
    if (missing.claim === "Budget" && hasBudget) continue;
    if (missing.claim === "Launch date" && (hasDate || allDated)) continue;
    if (items.some((i) => i.settles === missing.claim && i.status !== "blocked")) continue;
    items.push({ id: `item-${items.length + 1}`, ...missing });
  }

  const settled = settle(items);
  const only = (status: Item["status"]) => settled.filter((i) => i.status === status);
  return {
    confirmed: only("confirmed"),
    unclear: only("unclear"),
    missing: only("missing"),
    blocked: only("blocked"),
  };
}
