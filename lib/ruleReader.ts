import { settlesDecision } from "./gapAnalysis";
import type { Candidate } from "./schema";

/**
 * Reads a message without the AI, for when Gemini is busy or can't be reached. It knows common things
 * by name and always quotes the client, and verifier.ts checks its work just as it checks the AI's.
 */

type Rule = { category: Candidate["category"]; find: RegExp };

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*";
const DAY = "(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?";
const COUNT = "(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
const SPAN = `${COUNT}\\s+(?:day|week|month)s?`;
const CURRENCY = "(?:rs\\.?|inr|usd|[₹$€£])";
const MONEY = `${CURRENCY}?\\s*\\d+(?:,\\d+)*(?:\\.\\d+)?(?:\\s*(?:k|lakhs?|rs|rupees?|inr|usd|dollars?|euros?|pounds?)\\b)?`;
// "menu page" names a page. "the page" and "5 page" don't.
const NOT_A_PAGE_NAME =
  "a|an|the|my|our|your|this|that|each|every|per|web|\\d+|two|three|four|five|six|seven|eight|nine|ten|few|single|one|of|and|with|need|want|add|make|create|have|include|includes|first|same|next|last|which|what|home|landing|more|other|some|any|is|on|to|for|keep";

/** The first rule to claim some words keeps them, so longer names come first. */
const RULES: Rule[] = [
  { category: "budget", find: new RegExp(`\\b(?:(?:my|our|the|total)\\s+)?budget(?:\\s*(?:is|of|=|:|will be))*\\s*${MONEY}(?:\\s*(?:-|to)\\s*${MONEY})?`, "giu") },
  { category: "budget", find: /\btotal\s+(?:is\s+|of\s+|=\s*|:\s*)?(?:(?:rs\.?|[₹$€£])\s*\d+(?:,\d+)*(?:\.\d+)?k?|\d+(?:,\d+)*(?:\.\d+)?\s*(?:k|lakhs?|rs|rupees?|dollars?)\b)/gi },
  { category: "date", find: new RegExp(`\\b(?:(?:by|before|on|till|until)\\s+)?(?:${DAY},?\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?:,?\\s+'?(?:20\\d{2}|\\d{2})\\b)?`, "gi") },
  { category: "date", find: new RegExp(`\\b(?:(?:by|before|on|till|until)\\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s+20\\d{2}\\b)?`, "gi") },
  { category: "date", find: new RegExp(`\\b(?:${SPAN}\\s+from\\s+(?:now|today)|(?:in|within|after)\\s+${SPAN}(?!\\s+of\\b)|(?:in|within)\\s+a\\s+fortnight|day after tomorrow|(?:by|on|before|this|next)\\s+(?:next\\s+|this\\s+)?${DAY}\\b|(?:by\\s+)?(?:today|tomorrow|tonight)\\b|by\\s+(?:the\\s+)?end of (?:this\\s+|the\\s+)?month)`, "gi") },
  { category: "constraint", find: /\b(?:\d+|two|three|four|five|six|seven|eight|nine|ten)[\s-]+pages?\b/gi },
  { category: "deliverable", find: /\b(?:landing page|home ?page|online (?:store|shop)|web ?store|e-?commerce (?:website|site|store)|mobile app|web app|web ?site|visiting cards?|business cards?|menu card|social media posts?|instagram posts?|admin panel|dashboard|logo|poster|banner|flyer|brochure|invitation|reels?|video|presentation|ppt|portfolio site|app|site)\b/gi },
  { category: "deliverable", find: new RegExp(`\\b(?!(?:${NOT_A_PAGE_NAME})\\b)[a-z]+\\s+page\\b`, "gi") },
  {
    category: "feature",
    find: /\b(?:log ?in|sign ?up|registration|(?:contact|donation|enquiry|inquiry|booking|feedback|order) form|(?:appointment |online |table )?bookings?|book appointments?|online (?:payments?|orders?|ordering)|payment gateway|pay online|shopping cart|checkout|search bar|gallery|live chat|chat ?bot|chat support|ai (?:reply|replies|chat|assistant)|rate limit(?:er|ing)?|dark mode|notifications?|testimonials|customer reviews|faqs?|google maps?|blog|newsletter|browse [a-z]+|place orders?|order [a-z]+s|track orders?|see the [a-z]+|upload [a-z]+)\b/gi,
  },
  { category: "style", find: /\b(?:dark|light|black|white|red|pink|blue|green|yellow|orange|purple|gold|golden|brown|grey|gray|beige|cream|pastel)(?: (?:and|&) [a-z]+)? (?:colou?rs?|theme)\b/gi },
  { category: "constraint", find: /\b(?:use (?!it\b|the\b|this\b|that\b|my\b|our\b|a\b|an\b|your\b)[a-z][\w.]+|(?:must|should|has to) work on [a-z]+)\b/gi },
];

const CLAUSE = /[^.;,!?\n]+/g;
const SAID_NO = /\b(?:no|not|never|without|don['’]?t (?:need|want|add)|avoid|skip)\s+(?:need\s+|want\s+|any\s+|an?\s+|the\s+|have\s+|add\s+)*$/i;
/** "The menu on my website" is about something that exists already. */
const EXISTS = /\b(?:on|from|in|to|of) (?:my|our|the)(?: [a-z]+)? $|\b(?:old|existing|current|previous) $/i;
const PEOPLE = ["Who supplies the content", "Who approves the finished work"] as const;

export function readByRules(message: string): Candidate[] {
  const taken: { start: number; end: number; candidate: Candidate }[] = [];
  const free = (start: number, end: number) => taken.every((one) => end <= one.start || start >= one.end);
  const take = (start: number, end: number, candidate: Omit<Candidate, "claim" | "quote">) => {
    const quote = message.slice(start, end);
    if (!free(start, end)) return;
    taken.push({ start, end, candidate: { ...candidate, quote, claim: quote.replace(/\s+/g, " ") } });
  };

  // Who does what, first: in "I'll send the logo" the logo is not something to make
  for (const clause of message.matchAll(CLAUSE)) {
    const start = clause.index + (clause[0].length - clause[0].trimStart().length);
    const words = clause[0].trim();
    if (!words || words.split(/\s+/).length > 14) continue;
    const settles = PEOPLE.find((decision) => settlesDecision(decision, words));
    if (settles) take(start, start + words.length, { category: "responsibility", settles });
  }

  for (const { category, find } of RULES) {
    for (const m of message.matchAll(find)) {
      let start = m.index;
      const end = start + m[0].length;
      const before = message.slice(0, start);
      if (category === "deliverable" && EXISTS.test(before)) continue;
      const no = SAID_NO.exec(before);
      if (no) start = no.index;
      take(start, end, {
        category: no ? "constraint" : category,
        ...(category === "budget" && !no ? { settles: "Budget" as const } : {}),
      });
    }
  }

  // "a site" is the same thing as "a website" said a second time
  const site = /^(?:web ?)?site$/i;
  const firstSite = taken.filter(({ candidate }) => site.test(candidate.claim)).sort((a, b) => a.start - b.start)[0];
  return taken
    .filter((one) => !site.test(one.candidate.claim) || one === firstSite)
    .sort((a, b) => a.start - b.start)
    .slice(0, 40)
    .map(({ candidate }) => candidate);
}

