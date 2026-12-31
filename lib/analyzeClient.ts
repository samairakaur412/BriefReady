import type { AnalyzeResponse, ErrorResponse, ReplyContext } from "./schema";

/** The route may run for 60 seconds, so this only catches a lost connection. */
const GIVE_UP_MS = 65_000;
const KEPT = "Your text is still here.";

export type CheckResult = { ok: true; data: AnalyzeResponse } | { ok: false; message: string };

/** Sends the message to our own API. It never throws, and never makes up a result. */
export async function analyze(request: string, signal: AbortSignal, context?: ReplyContext): Promise<CheckResult> {
  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request, context }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(GIVE_UP_MS)]),
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.ok && typeof body === "object" && body !== null && "confirmed" in body) {
      return { ok: true, data: body as AnalyzeResponse };
    }
    // The rate limit answers before our API does, so it has no message of ours.
    if (response.status === 429) return { ok: false, message: `Too many checks in one minute. ${KEPT} Wait a minute, then try again.` };
    const message = (body as Partial<ErrorResponse> | null)?.error;
    return { ok: false, message: typeof message === "string" ? `${message} ${KEPT}` : `BriefReady couldn’t check this message. ${KEPT} Try again in a moment.` };
  } catch {
    return { ok: false, message: `BriefReady can’t be reached. ${KEPT} Check your connection and try again.` };
  }
}
