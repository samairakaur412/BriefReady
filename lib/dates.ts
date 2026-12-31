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

const WORDING_REJECT_PATTERNS = [
  /\basap\b/i,
  /\bsoon\b/i,
  /\bnext\s+(?:week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  /\ba\s+few\b/i,
  /\ba\s+couple\b/i,
  /\bseveral\b/i,
  /\b(?:about|around|roughly|approximately|maybe|perhaps|possibly)\b/i,
  /\bworking\s+days?\b/i,
  /\bbusiness\s+days?\b/i,
  /\d+\s*[-–—to]+\s*\d+/i,
  /\b(?:after|following|from)\s+(?!now\b|today\b)[a-z]/i,
  /\bof\s+support\b/i,
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasTouchingDisqualifier(wording: string, sentence: string): boolean {
  if (!sentence) return false;
  const escaped = escapeRegex(wording);
  // Check "about/around/roughly/approximately/maybe/perhaps/possibly" directly before the wording
  const beforeRe = new RegExp(`\\b(?:about|around|roughly|approximately|maybe|perhaps|possibly)\\s+${escaped}`, "i");
  if (beforeRe.test(sentence)) return true;
  // Check "after/following/from <word>", "of <event>", or "of support" directly after the wording
  const afterRe = new RegExp(`${escaped}\\s+(?:(?:after|following|from)\\s+(?!now\\b|today\\b)[a-z]|of\\s+(?!this\\s+month\\b|the\\s+month\\b)[a-z])`, "i");
  if (afterRe.test(sentence)) return true;
  return false;
}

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

  // Reject if the wording itself contains disqualifying qualifiers or ranges,
  // or if disqualifying words directly touch the wording in the sentence.
  for (const pattern of WORDING_REJECT_PATTERNS) {
    if (pattern.test(w)) return null;
  }
  if (hasTouchingDisqualifier(w, s)) return null;

  const lower = w.toLowerCase();

  if (/\btoday\b/.test(lower)) return toISODate(start);
  if (/\btomorrow\b/.test(lower)) return toISODate(addDays(start, 1));

  if (/\b(?:end\s+of\s+(?:this|the)\s+month|within\s+this\s+month)\b/.test(lower)) {
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0, 12, 0, 0, 0);
    return toISODate(end);
  }

  if (/\bwithin\s+this\s+week\b/.test(lower)) {
    const daysUntilSunday = (7 - start.getDay()) % 7;
    return toISODate(addDays(start, daysUntilSunday));
  }

  if (/\b(?:within\s+)?a\s+fortnight\b/.test(lower)) {
    return toISODate(addDays(start, 14));
  }

  const byDay = /\bby\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(lower);
  if (byDay) {
    const target = WEEKDAYS[byDay[1]];
    const current = start.getDay();
    const diff = (target - current + 7) % 7 || 7;
    return toISODate(addDays(start, diff));
  }

  const cleaned = lower
    .replace(/^(?:(?:the|my|our|deadline|launch|due|delivery|need|needed|want|it|is|ready|done|finished|exactly|only|just)\b[\s:]*)+/i, "")
    .replace(/^(?:(?:within|in|over)\s+(?:the\s+next|next|under|less\s+than)\s+|(?:maximum|at\s+most|no\s+more\s+than)\s+)/i, "")
    .replace(/\s+(?:only|time|max|at\s+most)$/i, "")
    .replace(/[.!]+$/, "");

  const qtyMatch = /^(?:(?:in|within)\s+)?(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+(hour|hours|day|days|week|weeks|month|months)(?:\s+from\s+(?:now|today))?$/i.exec(
    cleaned,
  );
  if (qtyMatch) {
    const n = parseCount(qtyMatch[1]);
    if (!n) return null;
    const unit = qtyMatch[2].toLowerCase();
    if (unit.startsWith("hour")) return toISODate(addDays(start, Math.ceil(n / 24)));
    if (unit.startsWith("day")) return toISODate(addDays(start, n));
    if (unit.startsWith("week")) return toISODate(addDays(start, n * 7));
    if (unit.startsWith("month")) return toISODate(addMonths(start, n));
  }

  return null;
}

/** Parses `"14 January 2027"` back into `"2027-01-14"`, or `null`. */
export function displayDateToISO(display: string): string | null {
  const m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(display.trim());
  if (!m) return null;
  const monthIdx = MONTHS.findIndex((name) => name.toLowerCase() === m[2].toLowerCase());
  if (monthIdx === -1) return null;
  const day = Number(m[1]);
  const year = Number(m[3]);
  const d = new Date(year, monthIdx, day, 12, 0, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== monthIdx || d.getDate() !== day) return null;
  return toISODate(d);
}

/** Finds a relative deadline phrase in raw message text for rules-only suggestion. */
export function findDeadlinePhrase(text: string): string | null {
  const m =
    /\b(?:(?:within|in|over)\s+(?:the\s+next|next|under|less\s+than)\s+(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+(?:hour|hours|day|days|week|weeks|month|months)|(?:maximum|at\s+most|no\s+more\s+than)\s+(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+(?:hour|hours|day|days|week|weeks|month|months)|(?:in|within)\s+(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+(?:hour|hours|day|days|week|weeks|month|months)(?:\s+from\s+(?:now|today))?|(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+(?:day|days|week|weeks|month|months)\s+(?:from\s+(?:now|today)|max|at\s+most)|(?:within\s+)?a\s+fortnight|by\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(?:by\s+the\s+)?end\s+of\s+(?:this|the)\s+month|within\s+this\s+(?:week|month))\b/i.exec(
      text,
    );
  if (m) {
    return resolveDate(m[0], text, localTodayISO()) ? m[0] : null;
  }
  const dayM = /\b(?:by|due|deadline|need(?:\s+it)?|needed|ready)\s+(today|tomorrow)\b/i.exec(text);
  return dayM ? dayM[1] : null;
}
