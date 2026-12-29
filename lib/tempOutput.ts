// TEMPORARY: replaced by Akshitaa's questionnaire, briefGenerator and checklist files.
import type { Item, Question } from "./schema";

export function buildQuestions(unclear: Item[], missing: Item[]): Question[] {
  return [...missing, ...unclear].slice(0, 7).map((item, index) => ({
    text:
      item.status === "missing"
        ? `Please confirm: ${item.claim.toLowerCase()}?`
        : `You wrote "${item.quote}". Can you be more specific?`,
    priority: index + 1,
    reason: item.reason,
  }));
}

export function buildChecklist(confirmed: Item[]): string[] {
  return confirmed
    .filter((i) => i.category === "deliverable" || i.category === "feature")
    .map((i) => i.claim);
}

export function buildBrief(confirmed: Item[], unclear: Item[], missing: Item[]): string {
  return [
    "PROJECT BRIEF",
    "",
    "Confirmed",
    ...(confirmed.length ? confirmed.map((i) => `- ${i.claim}`) : ["- Nothing confirmed yet"]),
    "",
    "To be confirmed",
    ...[...unclear, ...missing].map((i) => `- ${i.claim}: To be confirmed`),
  ].join("\n");
}
