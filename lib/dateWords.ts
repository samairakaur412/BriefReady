/** Every way of writing a date that BriefReady can point at, from "9 March" to "two weeks from now". */
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*";
const DAY = "(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?";
const COUNT = "(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
const SPAN = `${COUNT}\\s+(?:day|week|month)s?`;

const WAYS = [
  `\\b(?:(?:by|before|on|till|until)\\s+)?(?:${DAY},?\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?:,?\\s+'?(?:20\\d{2}|\\d{2})\\b)?`,
  `\\b(?:(?:by|before|on|till|until)\\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s+20\\d{2}\\b)?`,
  `\\b(?:${SPAN}\\s+from\\s+(?:now|today)|(?:in|within|after)\\s+${SPAN}(?!\\s+of\\b)|(?:in|within)\\s+a\\s+fortnight|day after tomorrow|(?:by|on|before|this|next)\\s+(?:next\\s+|this\\s+)?${DAY}\\b|(?:by\\s+)?(?:today|tomorrow|tonight)\\b|by\\s+(?:the\\s+)?end of (?:this\\s+|the\\s+)?(?:month|week|year)|(?:by\\s+|in\\s+|within\\s+)?(?:next|this)\\s+(?:week|month|year)\\b)`,
];

/** A new one each time, because a global pattern remembers where it stopped. */
export const DATE_WORDS = () => new RegExp(WAYS.join("|"), "gi");
