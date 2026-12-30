import type { Item } from "@/lib/schema";

/** What the AI proposed without the client's words behind it. Only for reading: nothing here is copied or asked. */
export function BlockedGuesses({ items }: { items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <details className="guesses">
      <summary>Blocked guesses ({items.length})</summary>
      <p className="note">The client didn’t say these. The AI suggested them, so BriefReady left them out of the brief and the questions.</p>
      <ul>
        {items.map(({ id, claim, reason }) => (
          <li key={id}>
            <span className="guesses__claim">{claim}</span>
            <span className="note guesses__why">{reason}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
