/**
 * Pure local-calendar date resolution for relative deadline phrases.
 * Never uses `toISOString()` for local dates so midnight in UTC+5:30 never shifts the day.
 */

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Returns today's local calendar date as `YYYY-MM-DD`. */
export function localTodayISO(now: Date = new Date()): string {
  return toISODate(now);
}

/** Formats a local `Date` as `YYYY-MM-DD`. */
export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Parses `YYYY-MM-DD` into a local `Date` (noon to avoid DST edge cases), or `null` if invalid. */
export function parseISODate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, month, day, 12, 0, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) return null;
  return d;
}

/** Formats `YYYY-MM-DD` as `"14 January 2027"`. */
export function formatDisplayDate(iso: string): string {
  const d = parseISODate(iso);
  if (!d) return iso;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function addDays(start: Date, days: number): Date {
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + days, 12, 0, 0, 0);
}

function addMonths(start: Date, months: number): Date {
  const targetMonth = start.getMonth() + months;
  const year = start.getFullYear() + Math.floor(targetMonth / 12);
  const month = ((targetMonth % 12) + 12) % 12;
  const lastDayOfMonth = new Date(year, month + 1, 0, 12, 0, 0, 0).getDate();
  const day = Math.min(start.getDate(), lastDayOfMonth);
  return new Date(year, month, day, 12, 0, 0, 0);
}

function parseCount(raw: string): number | null {
  const lower = raw.toLowerCase().trim();
  if (lower === "a" || lower === "an") return 1;
  if (lower in NUMBER_WORDS) return NUMBER_WORDS[lower];
  if (/^\d+$/.test(lower)) {
    const n = Number(lower);
    return n > 0 ? n : null;
  }
  return null;
}

/** The date words themselves are not exact. */
const NOT_EXACT = [
  /\basap\b/i,
  /\bsoon\b/i,
  /\bnext\s+(?:week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  /\ba\s+few\b/i,
  /\bseveral\b/i,
  /\b(?:about|around|roughly|approximately|maybe|perhaps|possibly)\b/i,
  /\d+\s*(?:-|–|—|to)\s*\d+/i,
];

/**
 * Words around the date that change it. They must stand right next to it, so "a website about cakes
 * in 2 weeks" and "a few pages within 1 week" still get their date.
 */
const CHANGED_BY = [
  /\b(?:about|around|roughly|approximately|maybe|perhaps|possibly)\s+(?:in\s+|within\s+)?(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+(?:day|week|month)/i,
  /\b(?:\d+|one|two|three|four|five|six)\s*(?:-|–|—|to|or)\s*(?:\d+|two|three|four|five|six|seven)\s+(?:day|week|month)/i,
  /\b(?:working|business)\s+days?\b/i,
  /\b(?:day|week|month)s?\s+(?:after|following|from)\s+(?!now\b|today\b)[a-z]/i,
  /\b(?:day|week|month)s?\s+of\b/i,
];

/**
 * Resolves a relative date wording (with its surrounding sentence) from `startDate`
 * into a local `YYYY-MM-DD` string, or `null` if it is ambiguous, relative to another event,
 * or cannot be calculated deterministically.
 */
export function resolveDate(
  wording: string,
  sentence: string,
  startDate: Date | string,
): string | null {
  const start = typeof startDate === "string" ? parseISODate(startDate) : new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 12, 0, 0, 0);
  if (!start || Number.isNaN(start.getTime())) return null;

  const w = wording.trim();
  const s = sentence.trim();
  if (!w) return null;

  // "Need it the day after tomorrow" is exact, although it has the word "after"
  if (/\bday\s+after\s+tomorrow\b/i.test(w)) return toISODate(addDays(start, 2));

  // Reject if either the wording or surrounding sentence contains disqualifying qualifiers or event-relative phrasing.
  if ([...NOT_EXACT, ...CHANGED_BY].some((pattern) => pattern.test(w)) || CHANGED_BY.some((pattern) => pattern.test(s))) return null;

  const lower = w.toLowerCase();

  if (/\btoday\b/.test(lower)) return toISODate(start);
  if (/\btomorrow\b/.test(lower)) return toISODate(addDays(start, 1));

  if (/\bend\s+of\s+(?:this\s+)?month\b/.test(lower)) {
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0, 12, 0, 0, 0);
    return toISODate(end);
  }

  const byDay = /\b(?:by|on|this)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(lower);
  if (byDay) {
    const target = WEEKDAYS[byDay[1]];
    const current = start.getDay();
    const diff = (target - current + 7) % 7 || 7;
    return toISODate(addDays(start, diff));
  }

  const qtyMatch = /^(?:(?:in|within)\s+)?(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+(day|days|week|weeks|month|months)(?:\s+from\s+(?:now|today))?$/i.exec(
    lower.replace(/^(?:(?:the|my|our|deadline|launch|due|delivery|need|needed|want|it|is|ready|done|finished|exactly|only|just)\b[\s:]*)+/i, "").replace(/\s+(?:only|time|max)$/i, "").replace(/[.!]+$/, ""),
  );
  // "Do it two weeks from now", "need it within 2 weeks time": the small words around it make it exact
  const inside = /\b(?:in|within|after)\s+(COUNT)\s+(days?|weeks?|months?)\b|\b(COUNT)\s+(days?|weeks?|months?)\s+from\s+(?:now|today)\b/;
  const loose = new RegExp(inside.source.replaceAll("COUNT", "an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\d+")).exec(lower);
  if (/\b(?:in|within)\s+a\s+fortnight\b/.test(lower)) return toISODate(addDays(start, 14));
  const [amount, period] = qtyMatch ? [qtyMatch[1], qtyMatch[2]] : loose ? [loose[1] ?? loose[3], loose[2] ?? loose[4]] : [];
  if (amount && period) {
    const n = parseCount(amount);
    if (!n) return null;
    const unit = period.toLowerCase();
    if (unit.startsWith("day")) return toISODate(addDays(start, n));
    if (unit.startsWith("week")) return toISODate(addDays(start, n * 7));
    if (unit.startsWith("month")) return toISODate(addMonths(start, n));
  }

  return null;
}

/** "15 January" becomes 2027-01-15: the next one after the message was sent. Null if there is none, or more than one. */
export function absoluteDate(text: string, sentOn: string): string | null {
  const month = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  const lower = text.toLowerCase();
  const dayFirst = [...lower.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month}\\b\\.?,?(?:\\s+'?(20\\d{2}|\\d{2})\\b)?`, "g"))].map((m) => [m[1], m[2], m[3]]);
  const monthFirst = [...lower.matchAll(new RegExp(`\\b${month}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:-|to)\\s*\\d)(?:,?\\s+(20\\d{2})\\b)?`, "g"))].map((m) => [m[2], m[1], m[3]]);
  const found = dayFirst.length > 0 ? dayFirst : monthFirst;
  if (found.length !== 1 || wrongWeekday(text) || /\d\s*(?:-|to)\s*\d/.test(lower)) return null;
  const [day, name, year] = found[0];
  const number = MONTHS.findIndex((one) => one.toLowerCase().startsWith(name)) + 1;
  const iso = (y: number) => `${y}-${String(number).padStart(2, "0")}-${day.padStart(2, "0")}`;
  const written = year ? iso(Number(year.length === 2 ? `20${year}` : year)) : iso(Number(sentOn.slice(0, 4)));
  const date = !year && written < sentOn ? iso(Number(sentOn.slice(0, 4)) + 1) : written;
  return parseISODate(date) ? date : null;
}

/** Can these words be put on a calendar? "By next week" and "in March" can't, so the client is asked. */
export const isExactDate = (words: string, around: string, today: string = localTodayISO()): boolean =>
  resolveDate(words, around, today) !== null || absoluteDate(words, today) !== null;

/** "two weeks from now" becomes "14 January 2027 (two weeks from now)". A real date stays as it is. */
export function withDate(words: string, today: string = localTodayISO()): string {
  if (/\d\s*(?:st|nd|rd|th)?\s*(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d/i.test(words)) return words;
  const iso = resolveDate(words, words, today);
  return iso ? `${formatDisplayDate(iso)} (${words})` : words;
}

/** "Sat 3rd Jan 27" can't be right, because that day is a Sunday. Only checked when the year is given. */
export function wrongWeekday(text: string): string | null {
  const lower = text.toLowerCase();
  const day = /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/.exec(lower)?.[1];
  const date = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+'?(20\d{2}|\d{2})\b/.exec(lower);
  if (!day || !date) return null;
  const month = MONTHS.findIndex((name) => name.toLowerCase().startsWith(date[2])) + 1;
  const year = date[3].length === 2 ? `20${date[3]}` : date[3];
  const iso = `${year}-${String(month).padStart(2, "0")}-${date[1].padStart(2, "0")}`;
  const real = parseISODate(iso);
  if (!real) return `${date[1]} ${MONTHS[month - 1]} ${year} is not a real date.`;
  const name = Object.keys(WEEKDAYS)[real.getDay()];
  return name.startsWith(day) ? null : `${formatDisplayDate(iso)} is a ${name[0].toUpperCase()}${name.slice(1)}.`;
}
