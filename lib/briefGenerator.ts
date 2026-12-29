/**
 * @file lib/briefGenerator.ts
 * @description Formats verified scope items into a structured, human-readable project brief
 * for the BriefReady pipeline.
 *
 * Follows the exact input/output contract defined in `lib/tempOutput.ts` and uses the shared
 * `Item` type from `lib/schema.ts`.
 */

import type { Item } from "./schema";

/**
 * Generates a plain-text project brief separating confirmed commitments from open items.
 *
 * @param confirmed - Items backed by clear, unambiguous evidence in the client's request.
 * @param unclear - Items mentioned in the request that still need clarification.
 * @param missing - Required scope items that were not mentioned at all.
 * @returns A formatted multi-line string with "Confirmed" and "To be confirmed" sections.
 *
 * Edge cases:
 * - If `confirmed` is empty, renders `"- Nothing confirmed yet"` instead of leaving the section blank.
 * - If both `unclear` and `missing` are empty, the "To be confirmed" section header is still included
 *   with no bullet items underneath.
 */
export function buildBrief(confirmed: Item[], unclear: Item[], missing: Item[]): string {
  // Group verified items into two clear sections so stakeholders can immediately see
  // what is locked in versus what still requires client sign-off.
  return [
    "PROJECT BRIEF",
    "",
    "Confirmed",
    // Provide an explicit fallback line when nothing is confirmed yet so the section never looks broken.
    ...(confirmed.length ? confirmed.map((i) => `- ${i.claim}`) : ["- Nothing confirmed yet"]),
    "",
    "To be confirmed",
    // Combine `unclear` and `missing` into a single "To be confirmed" list so every
    // unresolved item is tracked in one place without duplicating section headers.
    ...[...unclear, ...missing].map((i) => `- ${i.claim}: To be confirmed`),
  ].join("\n");
}
