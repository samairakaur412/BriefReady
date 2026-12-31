import { z } from "zod";
import { CategorySchema, DecisionSchema } from "./schema";

/** Kept in this tab only: a refresh keeps it, closing the tab clears it. Change the number if the shape changes. */
const KEY = "briefready:team:v1";

const item = z.object({
  id: z.string().min(1),
  category: z.union([CategorySchema, z.literal("decision")]),
  claim: z.string(),
  status: z.enum(["confirmed", "unclear", "missing", "blocked"]),
  reason: z.string(),
  quote: z.string().optional(),
  evidenceStart: z.number().optional(),
  evidenceEnd: z.number().optional(),
  byUser: z.enum(["wording", "decision"]).optional(),
  labelByUser: z.boolean().optional(),
  decision: z.string().optional(),
  from: z.number().optional(),
  settles: DecisionSchema.optional(),
  part: z.string().optional(),
  ask: z.string().optional(),
  answers: z.string().optional(),
});

const answered = z.object({ question: z.string(), before: item, itemId: z.string() });

const result = z
  .object({
    letters: z.array(z.string()).min(1),
    letterDates: z.array(z.string()).optional(),
    isSample: z.boolean(),
    rulesOnly: z.boolean().optional(),
    items: z.array(item),
    blocked: z.array(item),
    done: z.array(z.string()),
    hidden: z.array(z.string()),
    edited: z.boolean(),
    answered: z.array(answered).default([]),
  })
  // A quote that no longer matches the text would be shown as the client's words. Never restore that.
  .refine(({ letters, items }) =>
    items.every(({ quote, evidenceStart, evidenceEnd, from }) => quote === undefined || letters[from ?? 0]?.slice(evidenceStart, evidenceEnd) === quote));

const workSchema = z.object({ draft: z.string(), replyDraft: z.string().nullable(), result: result.nullable() });
export type SavedWork = z.infer<typeof workSchema>;

/** Reading window.sessionStorage can itself throw, so it is passed as a function. */
type Store = () => Pick<Storage, "getItem" | "setItem" | "removeItem">;
const browser: Store = () => window.sessionStorage;

/** Null when nothing is saved, or when it is damaged. */
export function loadWork(store: Store = browser): SavedWork | null {
  try {
    return workSchema.parse(JSON.parse(store().getItem(KEY) ?? "null"));
  } catch {
    return null;
  }
}

/** False when the browser refused, for example because storage is full or turned off. */
export function saveWork(work: SavedWork, store: Store = browser): boolean {
  try {
    if (work.result === null && work.draft === "") store().removeItem(KEY);
    else store().setItem(KEY, JSON.stringify(work));
    return true;
  } catch {
    return false;
  }
}
