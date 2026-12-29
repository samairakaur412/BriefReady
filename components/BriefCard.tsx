import type { Item } from "@/lib/schema";
import { LabelMark } from "./art";

export const LABELS = {
  confirmed: { icon: "✓", word: "Confirmed" },
  unclear: { icon: "?", word: "Unclear" },
  missing: { icon: "○", word: "Missing" },
} as const;

type Props = { item: Item; selected: boolean; onPick: () => void; onShow: () => void };

export function BriefCard({ item, selected, onPick, onShow }: Props) {
  if (item.status === "blocked") return null; // blocked guesses have their own list
  const { icon, word } = LABELS[item.status];
  return (
    <li className={`card card--${item.status}`} data-item={item.id} data-selected={selected || undefined}>
      <button type="button" className="card__pick" aria-pressed={selected} onClick={onPick}>
        <span className="card__label"><span aria-hidden="true">{icon}</span> {word}</span>{" "}
        <strong className="card__claim">{item.claim}</strong>
        {item.quote ? (
          <q className="strip" data-landing>{item.quote.replace(/\s+/g, " ").trim()}</q>
        ) : (
          <span className="card__empty"><span className="gap" data-landing /> To be confirmed</span>
        )}
        {item.status === "unclear" && <span className="card__why">{item.reason}</span>}
      </button>
      <LabelMark status={item.status} />
      {selected && <button type="button" className="link show" onClick={onShow}>Show in message</button>}
    </li>
  );
}
