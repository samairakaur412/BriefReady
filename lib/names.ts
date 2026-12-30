import { findVagueTerms } from "./gapAnalysis";

/**
 * Names such as "Modern Bakery" or "ASAP Couriers" contain vague words without being vague.
 * The AI reads the message in context and lists the names. This file checks that each name is
 * really in the message, then hides it from the word rules. It also finds clear names by itself.
 */

// "called Modern", "named Simple Living"
const INTRODUCED =
  /\b(?:called|named|name is|name's|name:)\s+["“'‘]?(\p{Lu}[\p{L}\p{N}&'’-]*(?: \p{Lu}[\p{L}\p{N}&'’-]*){0,3})/gu;

// "Modern Bakery": a capital letter on a vague word and on the word after it
const TWO_CAPITALS = /(?<![\p{L}\p{N}])(\p{Lu}[\p{L}-]*) (\p{Lu}\p{Ll}[\p{L}'’-]*)/gu;

// After these, "Modern ..." is probably just a title in capitals, not a name
const ORDINARY =
  /^(website|site|web|app|logo|design|look|style|theme|page|poster|banner|video|reel|and|or|but|please|thanks|thank|regards|we|i|it|the|a|an|my|our|budget|need|also)$/i;

// "Need it ASAP" is a deadline, even when the company is called ASAP
const NOT_A_NAME_AFTER =
  /\b(need|needed|it|this|that|them|done|ready|live|finish\w*|deliver\w*|start|please|reply|back)\s+$/i;

type Span = { start: number; end: number };

function nameSpans(text: string, namesFromAI: readonly string[]): Span[] {
  const spans: Span[] = [];
  for (const m of text.matchAll(INTRODUCED)) {
    const start = m.index + m[0].length - m[1].length;
    spans.push({ start, end: start + m[1].length });
  }
  for (const m of text.matchAll(TWO_CAPITALS)) {
    const startsVague = findVagueTerms(m[1]).length > 0;
    if (startsVague && !ORDINARY.test(m[2]) && findVagueTerms(m[2]).length === 0) {
      spans.push({ start: m.index, end: m.index + m[0].length });
    }
  }
  const introduced = spans.map(({ start, end }) => text.slice(start, end));
  for (const name of new Set([...namesFromAI.map((n) => n.trim()), ...introduced])) {
    if (!name || name.split(/\s+/).length > 6) continue;
    // Same capitals only, so the brand "Modern" does not hide "a modern look"
    for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + name.length)) {
      const end = at + name.length;
      const wholeWord = !/[\p{L}\p{N}]/u.test((text[at - 1] ?? " ") + (text[end] ?? " "));
      if (wholeWord && !NOT_A_NAME_AFTER.test(text.slice(0, at))) spans.push({ start: at, end });
    }
  }
  return spans;
}

/** The same text with every name blanked out. The length stays the same, so positions still match. */
export function hideNames(text: string, namesFromAI: readonly string[] = []): string {
  let hidden = text;
  for (const { start, end } of nameSpans(text, namesFromAI)) {
    hidden = hidden.slice(0, start) + "x".repeat(end - start) + hidden.slice(end);
  }
  return hidden;
}
