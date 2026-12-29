/**
 * @file lib/questionnaire.ts
 * @description Generates prioritized client clarification questions from unclear and missing
 * scope items in the BriefReady verification pipeline.
 *
 * Follows the exact input/output contract defined in `lib/tempOutput.ts` and uses the shared
 * `Item` and `Question` types from `lib/schema.ts`.
 */

import type { Item, Question } from "./schema";

/**
 * Builds a prioritized list of client-facing clarification questions from `unclear` and `missing` items.
 *
 * @param unclear - Verified items that were mentioned in the request but are too vague to price or execute.
 * @param missing - Required scope items (e.g., timeline, budget, responsibilities) absent from the request.
 * @returns Up to 7 prioritized `Question` objects, ordered with `missing` items first (`priority: 1` = ask first).
 *
 * Edge cases:
 * - If both `unclear` and `missing` are empty, returns `[]`.
 * - If total items exceed 7, truncates to the top 7 so the client isn't overwhelmed.
 * - If an `unclear` item has an undefined `quote`, interpolates safely without throwing.
 */
export function buildQuestions(unclear: Item[], missing: Item[]): Question[] {
  // Prioritize `missing` items before `unclear` items because completely absent scope
  // (e.g., budget or deadline) blocks project kickoff more than vague wording.
  // Cap at 7 questions to keep the client questionnaire concise and actionable.
  return [...missing, ...unclear].slice(0, 7).map((item, index) => ({
    // Missing items have no source quote, so ask for confirmation directly;
    // unclear items reference the client's exact quote so they know what to clarify.
    text:
      item.status === "missing"
        ? `Please confirm: ${item.claim.toLowerCase()}?`
        : `You wrote "${item.quote ?? ""}". Can you be more specific?`,
    // 1-based priority where 1 is the highest-priority question to ask first.
    priority: index + 1,
    reason: item.reason,
  }));
}
