import { ExtractionSchema } from "./schema";

/** Three tries of 17 seconds and two short waits fit in the 60 seconds the route may run. */
const TRIES = 3;
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Asks the AI up to three times. gemini.ts uses another model after a failure, and the short wait
 * gives a busy server a moment. Returns null when every try fails.
 */
export async function tryAI(ask: () => Promise<unknown>, wait: (ms: number) => Promise<void> = sleep) {
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    try {
      return ExtractionSchema.parse(await ask());
    } catch (error) {
      // Log only the type of error, never the client's text.
      console.error("extraction failed", attempt, error instanceof Error ? error.name : "unknown");
      if (attempt < TRIES) await wait(attempt * 700);
    }
  }
  return null;
}
