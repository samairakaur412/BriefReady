/** Finds amounts of money, so an amount the AI skipped is never lost. */

const AMOUNT =
  /(?:(?:rs\.?|inr|usd|[₹$€£])\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|lakhs?)\b)?|\b\d[\d,]*(?:\.\d+)?\s*(?:k|lakhs?|rs|rupees?|inr|usd|dollars?|bucks|euros?|pounds?)\b)/gi;
// "10k followers" is not money, and "500 rs each" is the price of something the client sells
const COUNTS_THINGS =
  /^\s*\+?\s*(?:\w+\s+)?(?:followers?|users?|people|visitors?|views?|likes?|subscribers?|customers?|clients|words?|products?|orders?|items?|photos?|images?|steps?|km|run|race|marathon|resolution|each|per|a month|monthly)\b/i;
const A_PRICE = /\b(?:above|over|orders? of|sell\w*(?: \w+){0,3}|priced?|prices?|worth|fees?|costs)(?:\s+(?:is|are|at|for|like|from))?\s*$/i;
const CLAUSE_END = /[.;,!?\n]|\s(?:but|and|or|plus)\s/gi;

export type Amount = { start: number; end: number; clause: { start: number; end: number } };

export function findAmounts(text: string): Amount[] {
  const found = [...text.matchAll(AMOUNT)]
    .map((m) => ({ start: m.index, end: m.index + m[0].length }))
    .filter(({ start, end }) => !COUNTS_THINGS.test(text.slice(end)) && !A_PRICE.test(text.slice(0, start)));
  return found.map((amount) => ({ ...amount, clause: clauseAround(text, amount, found) }));
}

/** The words that say whose money it is, such as "boss said 5k". Only the amount if that gets long. */
function clauseAround(text: string, { start, end }: { start: number; end: number }, all: { start: number; end: number }[]) {
  let from = 0;
  let to = text.length;
  for (const m of text.matchAll(CLAUSE_END)) {
    if (m.index + m[0].length <= start) from = m.index + m[0].length;
    if (m.index >= end) {
      to = m.index;
      break;
    }
  }
  while (/\s/.test(text[from] ?? "")) from++;
  while (to > end && /\s/.test(text[to - 1])) to--;
  const others = all.some((other) => other.start !== start && other.start >= from && other.end <= to);
  const long = text.slice(from, to).split(/\s+/).length > 8;
  return others || long ? { start, end } : { start: from, end: to };
}

/** "5k to 10k" or "between 5k and 10k" is one budget. */
export const isRange = (between: string) => /^\s*(?:-|–|—|to|or|and|upto|up to)\s*$/i.test(between);
