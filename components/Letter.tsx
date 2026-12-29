import type { Item } from "@/lib/schema";
import { segment } from "@/lib/screen";

type Props = { message: string; items: Item[]; onPick: (id: string) => void };

/** Longer messages use smaller writing, so more of the letter fits on screen. */
function sizeOf(length: number): "large" | "medium" | "small" {
  if (length <= 260) return "large";
  return length <= 700 ? "medium" : "small";
}

export function Letter({ message, items, onPick }: Props) {
  const holes = items.filter((item) => item.status === "missing");
  return (
    <section className="sheet" aria-labelledby="letter-title">
      <h2 id="letter-title">Client’s message</h2>
      <p className="note">Locked, so the words stay exact</p>
      {/* Scrolls when long, so it must be reachable by keyboard. */}
      <div className="words" data-size={sizeOf(message.trim().length)} data-words tabIndex={message.length > 700 ? 0 : undefined} role="group" aria-label="The message">
        {segment(message, items).map(({ text, start, ids }) =>
          ids.length > 0 ? (
            // The brief items do the same job for keyboard users.
            <mark key={start} data-quotes={ids.join(" ")} onClick={() => onPick(ids[0])}>{text}</mark>
          ) : (
            <span key={start}>{text}</span>
          ),
        )}
      </div>
      {holes.length > 0 && (
        <div className="holes">
          <h3>Not in the message</h3>
          <ul>
            {holes.map((item) => (
              <li key={item.id}>{item.claim}<span className="hole" data-hole={item.id} /></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
