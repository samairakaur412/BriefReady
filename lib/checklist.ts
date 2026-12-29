/**
 * @file lib/checklist.ts
 * @description Extracts an actionable deliverables checklist from confirmed scope items
 * in the BriefReady pipeline.
 *
 * Follows the exact input/output contract defined in `lib/tempOutput.ts` and uses the shared
 * `Item` type from `lib/schema.ts`.
 */

import type { Item } from "./schema";

/**
 * Builds a list of deliverable and feature claims from `confirmed` items.
 *
 * @param confirmed - Verified items that have clear evidence in the client's request.
 * @returns An array of `claim` strings for items categorized as `"deliverable"` or `"feature"`.
 *
 * Edge cases:
 * - If `confirmed` is empty or contains no `"deliverable"`/`"feature"` items, returns `[]`.
 * - Non-deliverable categories (e.g., `"budget"`, `"date"`, `"constraint"`) are excluded.
 */
export function buildChecklist(confirmed: Item[]): string[] {
  // Only `confirmed` items enter the checklist: `unclear`, `missing`, or `blocked` items
  // are excluded so teams never commit to unverified or ambiguous deliverables.
  // Filter to `deliverable` and `feature` categories so metadata like budget or dates
  // doesn't clutter the actionable build checklist.
  return confirmed
    .filter((i) => i.category === "deliverable" || i.category === "feature")
    .map((i) => i.claim);
}
