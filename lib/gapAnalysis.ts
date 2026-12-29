import type { Candidate, Item } from "./schema";
import { verifyCandidate } from "./verifier";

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
      /\b(deadline|due|asap|as soon as possible|soon|quickly|fast|urgent(ly)?|today|tomorrow|(mon|tues|wednes|thurs|fri|satur|sun)day|within \w+ (day|week|month)s?|in \w+ (day|week|month)s?|(next|this) (week|month|year))\b|\b\d{1,2}(st|nd|rd|th)?\s+(of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d/i,
  },
  {
    claim: "Budget",
    settledBy: /\b(budget|cheap|affordable|rs\.?|inr|usd|rupees|dollars|lakhs?)\b|[₹$€£]\s*\d/i,
  },
  {
    claim: "Who supplies the content",
    settledBy:
      /\b(i|we|you|they)(['’]ll| will| can| have)?\s+(\w+\s+)?(send|provide|supply|share|write|give)\b/i,
  },
  {
    claim: "Full list of pages",
    settledBy: /\b(\d+|two|three|four|five|six|seven|eight|nine|ten|one|single)[\s-]+pages?\b/i,
    onlyIf: /\b(website|site|web ?page|landing page)\b/i,
  },
  {
    claim: "Who approves the finished work",
    settledBy: /\b(approv\w+|sign[\s-]?off|final say)\b/i,
  },
];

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

export function analyzeGaps(request: string, candidates: Candidate[]) {
  const items: Item[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const key = candidate.claim.trim().toLowerCase();
    if (seen.has(key)) continue; // the AI sometimes repeats itself
    seen.add(key);
    items.push(verifyCandidate(request, candidate, `item-${items.length + 1}`));
  }

  // Our own word list runs even if the AI forgot a vague word.
  for (const v of findVagueTerms(request)) {
    const alreadyShown = items.some(
      (i) =>
        i.status === "unclear" &&
        i.evidenceStart! <= v.start &&
        i.evidenceEnd! >= v.end &&
        findVagueTerms(i.quote!).length === 1,
    );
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

  for (const missing of findMissing(request)) {
    items.push({ id: `item-${items.length + 1}`, ...missing });
  }

  const only = (status: Item["status"]) => items.filter((i) => i.status === status);
  return {
    confirmed: only("confirmed"),
    unclear: only("unclear"),
    missing: only("missing"),
    blocked: only("blocked"),
  };
}
