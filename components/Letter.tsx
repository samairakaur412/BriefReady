import type { EditableItem } from "@/lib/edits";
import { segment } from "@/lib/screen";

type Props = {
  message: string;
  items: EditableItem[];
  onPick: (id: string) => void;
  from: number; // 0 for the first message, replies count from 1
  total: number; // with replies the writing is smaller, so they fit
};

/** Longer messages use smaller writing, so more of the letter fits on screen. */
function sizeOf(length: number, alone: boolean): "large" | "medium" | "small" {
  if (alone && length <= 260) return "large";
  return length <= 700 ? "medium" : "small";
}

export function Letter({ message, items, onPick, from, total }: Props) {
  const holes = from === 0 ? items.filter((item) => item.status === "missing") : [];
  const title = from === 0 ? "Client’s message" : total > 2 ? `Client’s reply ${from}` : "Client’s reply";
  return (
    <section className={from === 0 ? "sheet" : "sheet sheet--reply"} aria-labelledby={`letter-title-${from}`}>
      <h2 id={`letter-title-${from}`}>{title}</h2>
      <p className="note">Locked, so the words stay exact</p>
      {/* Scrolls when long, so it must be reachable by keyboard. */}
      <div className="words" data-size={sizeOf(message.trim().length, total === 1)} data-words tabIndex={message.length > 700 ? 0 : undefined} role="group" aria-label={from === 0 ? "The message" : "The reply"}>
        {segment(message, items.filter((item) => (item.from ?? 0) === from)).map(({ text, start, ids }) =>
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
