import type { Candidate, Item } from "./schema";
import { findVagueTerms } from "./gapAnalysis";
import { localTodayISO, isExactDate, resolveDate, wrongWeekday } from "./dates";
import { hideNames } from "./names";

// ---------- Finding the quote ----------

// Makes a simplified copy of the text for matching, and remembers where
// each character came from so we can point back at the untouched original.
function simplify(text: string) {
  let clean = "";
  const positions: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let char = text[i];
    if (/[\u2018\u2019]/.test(char)) char = "'";
    if (/[\u201C\u201D]/.test(char)) char = '"';
    if (/[\u2013\u2014]/.test(char)) char = "-";
    if (/\s/.test(char)) {
      if (clean === "" || clean.endsWith(" ")) continue;
      char = " ";
    }
    const lower = char.toLowerCase();
    clean += lower.length === 1 ? lower : char;
    positions.push(i);
  }
  return { clean, positions };
}

export function findQuote(request: string, quote: string) {
  const source = simplify(request);
  const wanted = simplify(quote).clean.trim();
  if (!wanted) return null;

  const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  let at = source.clean.indexOf(wanted);
  while (at !== -1) {
    const end = at + wanted.length;
    // "art" must not match inside "start"
    const cutsStart = isWordChar(source.clean[at - 1]) && isWordChar(wanted[0]);
    const cutsEnd = isWordChar(source.clean[end]) && isWordChar(wanted.at(-1));
    if (!cutsStart && !cutsEnd) {
      return { start: source.positions[at], end: source.positions[end - 1] + 1 };
    }
    at = source.clean.indexOf(wanted, at + 1);
  }
  return null;
}

// ---------- Numbers and dates ----------

const NUMBER_WORDS: Record<string, string> = {
  two: "2", three: "3", four: "4", five: "5", six: "6",
  seven: "7", eight: "8", nine: "9", ten: "10", twelve: "12",
};
const MONTHS_AND_DAYS =
  /\b(january|february|march|april|june|july|august|september|october|november|december|jan|feb|apr|jun|jul|aug|sept|sep|oct|nov|dec|monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|tonight)\b/g;

export function numbersAndDates(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const m of lower.matchAll(/(\d[\d,]*(?:\.\d+)?)(?:\s*(k|lakhs?)\b)?/g)) {
    let value = Number(m[1].replace(/,/g, ""));
    if (m[2] === "k") value *= 1000;
    if (m[2]?.startsWith("lakh")) value *= 100000;
    found.push(String(value));
  }
  for (const word of lower.match(/[a-z]+/g) ?? []) {
    if (NUMBER_WORDS[word]) found.push(NUMBER_WORDS[word]);
  }
  for (const m of lower.matchAll(MONTHS_AND_DAYS)) {
    const isMonth = !m[1].endsWith("day") && !/^to/.test(m[1]);
    found.push(isMonth ? m[1].slice(0, 3) : m[1]);
  }
  // "may" is usually a normal word, so only count it next to a number
  if (/\bmay\s+\d|\d(?:st|nd|rd|th)?\s+(?:of\s+)?may\b/.test(lower)) found.push("may");
  return found;
}

// ---------- Negation and unsure wording ----------

const NEGATIVE = /\b(no|not|never|without|don'?t|doesn'?t|isn'?t|won'?t|avoid|skip|exclude)\b/;
const NOT_REALLY_NEGATIVE =
  /\b(not only|no later than|no more than|no less than|no problem|no worries|don'?t forget)\b/g;
const UNSURE =
  /\b(maybe|perhaps|might|possibly|not sure|if possible|i think|probably|something like|roughly|approximately)\b/;

const plain = (text: string) =>
  simplify(text).clean.replace(NOT_REALLY_NEGATIVE, " ");

// The part of the sentence around the quote.
function surroundings(request: string, start: number, end: number) {
  const breaks = /[.;,!?\n]|\bbut\b|\band (?=we|i|need|want|must|should|please)/gi;
  let from = 0;
  let to = request.length;
  for (const m of request.matchAll(breaks)) {
    if (m.index < start) from = m.index + m[0].length;
    if (m.index >= end) {
      to = m.index;
      break;
    }
  }
  return {
    clause: plain(request.slice(Math.min(from, start), to)),
    before: plain(request.slice(Math.min(from, start), end)),
    after: plain(request.slice(end, to)).trim().split(" ").slice(0, 3).join(" "),
  };
}

// ---------- Words the AI added ----------

// Words that do not change the meaning of a requirement.
const NEUTRAL = new Set(
  ("a an the of for to in on with and or by at from as is are be will must should " +
    "can we i our my their it its this that they client user users needs need needed wants " +
    "want required require include includes including have has provide provides provided " +
    "supply supplies give gives gave giving send sends build create make new site website web page pages feature " +
    "section deadline date launch live budget design style style no not without do does")
    .split(" "),
);

const PICTURES = /^(pics?|pictures?|photos?|photographs?|images?)$/;
// "give", "gives" and "giving" are one word, and so are "pics" and "photos"
const stem = (word: string) => (PICTURES.test(word) ? "picture" : word.replace(/(ies|ing|es|ed|e|s|y)$/, ""));

export function contentWords(text: string) {
  return (simplify(text).clean.match(/[\p{L}\p{N}]+/gu) ?? []).filter(
    // numbers are skipped here because numbersAndDates() already checks them
    (word) => !NEUTRAL.has(word) && !/^\d/.test(word),
  );
}

export function addedWords(claim: string, quote: string) {
  const quoted = new Set(contentWords(quote).map(stem));
  const quotedNumbers = new Set(numbersAndDates(quote));
  const words = contentWords(claim);
  if (words.length === 0) {
    // e.g. claim "Website": the quote must still mention it
    const all = (text: string) => (simplify(text).clean.match(/\p{L}{3,}/gu) ?? []).map(stem);
    const inQuote = all(quote);
    return all(claim).some((w) => inQuote.includes(w)) || numbersAndDates(claim).length > 0
      ? []
      : [claim.toLowerCase()];
  }
  return words.filter(
    (word) =>
      !quoted.has(stem(word)) &&
      !numbersAndDates(word).some((n) => quotedNumbers.has(n)),
  );
}

// ---------- Questions the AI wrote ----------

/** Shown only if it is one short question and every number in it is the client's own. */
export function safeQuestion(question: string | undefined, clientWords: string): string | undefined {
  const text = question?.replace(/\s+/g, " ").trim() ?? "";
  if (text.length < 10 || text.length > 240 || !text.endsWith("?") || /https?:|www\./i.test(text)) return undefined;
  const said = numbersAndDates(clientWords);
  // "Which two or three websites do you like?" brings in no fact, so only figures and dates are checked
  const figures = text.replace(/\b(two|three|four|five|six|seven|eight|nine|ten|twelve)\b/gi, "");
  return numbersAndDates(figures).every((value) => said.includes(value)) ? text : undefined;
}

export const NOT_EXACT_DATE = "This is not an exact date.";

// ---------- The decision ----------

export function verifyCandidate(
  request: string,
  candidate: Candidate,
  id: string,
  names: readonly string[] = [],
): Item {
  const { category, claim, quote } = candidate;
   // Look outside names first, so "ASAP" is not matched to "ASAP Couriers"
  const found = findQuote(hideNames(request, names), quote) ?? findQuote(request, quote);

  // No quote, no claim.
  if (!found) {
    return {
      id, category, claim, status: "blocked",
      reason: quote.trim()
        ? "The quoted words are not in the client's message."
        : "No client words support this.",
    };
  }

  const item = {
    id, category, claim,
    quote: request.slice(found.start, found.end), // the client's exact words
    evidenceStart: found.start,
    evidenceEnd: found.end,
    ...(candidate.settles ? { settles: candidate.settles } : {}),
  };

  const inQuote = numbersAndDates(quote);
  const invented = numbersAndDates(claim).filter((n) => !inQuote.includes(n));
  if (invented.length > 0) {
    return {
      ...item, status: "blocked",
      reason: "The claim has a number or date that the quote does not.",
    };
  }

  const around = surroundings(request, found.start, found.end);
  const clientSaidNo = NEGATIVE.test(around.before) || NEGATIVE.test(around.after);
  if (clientSaidNo !== NEGATIVE.test(plain(claim))) {
    return {
      ...item, status: "unclear",
      reason: "The client's sentence and this claim disagree about yes or no.",
    };
  }

  if (UNSURE.test(around.clause)) {
    return { ...item, status: "unclear", reason: "The client sounds unsure about this." };
  }

  // Is the quote nothing but a vague word, like "need it ASAP"?
  // Names are hidden first, so the brand "Modern" is not read as a style.
  const quoteText = hideNames(request, names).slice(found.start, found.end);
  const vagueInQuote = findVagueTerms(quoteText);
  let rest = quoteText;
  for (const v of vagueInQuote) rest = rest.replace(quoteText.slice(v.start, v.end), " ");
  rest = rest.replace(/\b(a|an|the|it|this|we|i|is|be|as|in|need|needs|want|look|looks|very|please)\b/gi, " ");
  const onlyVague = vagueInQuote.length > 0 && !/\p{L}/u.test(rest);
  if (
    // A vague word in the claim counts only if it is vague in the quote too
    findVagueTerms(claim).some((c) => vagueInQuote.some((q) => q.term === c.term) || findVagueTerms(item.quote).every((q) => q.term !== c.term)) ||
    onlyVague ||
    (category === "date" && vagueInQuote.length > 0)
  ) {
    return { ...item, status: "unclear", reason: "This wording can mean different things." };
  }

  if (category === "date") {
    const reason = wrongWeekday(item.quote);
    if (reason) return { ...item, status: "unclear", reason };
    if (!isExactDate(item.quote, around.clause)) return { ...item, status: "unclear", reason: NOT_EXACT_DATE };
  }

  const added = addedWords(claim, item.quote);
  // Who does something: the client's own words say it best, so use those instead of the AI's
  if (added.length > 0 && category === "responsibility" && candidate.settles && !candidate.vague) {
    return { ...item, claim: item.quote.replace(/\s+/g, " "), status: "confirmed", reason: "Found in the client's exact words." };
  }
  if (added.length > 0) {
    return {
      ...item, status: "unclear",
      reason: `The quote does not say: ${added.join(", ")}.`,
    };
  }

  if (candidate.vague) {
    const canResolveDate =
      category === "date" &&
      resolveDate(quoteText, request.slice(Math.max(0, (item.evidenceStart ?? 0) - 80), Math.min(request.length, (item.evidenceEnd ?? quoteText.length) + 80)), localTodayISO()) !== null;
    if (!canResolveDate) {
      return { ...item, status: "unclear", reason: "This wording can mean different things." };
    }
  }

  return { ...item, status: "confirmed", reason: "Found in the client's exact words." };
}
