"use client";

import { useRef, useState } from "react";
import { isYours, type EditableItem } from "@/lib/edits";
import { LabelMark } from "./art";
import { WordingForm } from "./WordingForm";

export const LABELS = {
  confirmed: { icon: "✓", word: "Confirmed" },
  unclear: { icon: "?", word: "Unclear" },
  missing: { icon: "○", word: "Missing" },
  yours: { icon: "+", word: "Added by you" },
} as const;

type Props = {
  item: EditableItem;
  selected: boolean;
  onPick: () => void;
  onShow: () => void;
  onReword: (text: string) => void;
  onSettle: (answer: string) => void;
  onRemove: () => void;
};

export function BriefCard({ item, selected, onPick, onShow, onReword, onSettle, onRemove }: Props) {
  const [open, setOpen] = useState<"edit" | "settle" | null>(null);
  const pickButton = useRef<HTMLButtonElement>(null);
  if (item.status === "blocked") return null; // blocked guesses have their own list
  const kind = isYours(item) ? "yours" : item.status;
  const { icon, word } = LABELS[kind];

  function close() {
    setOpen(null);
    pickButton.current?.focus();
  }

  return (
    <li className={`card card--${kind}`} data-item={item.id} data-selected={selected || undefined}>
      <button type="button" ref={pickButton} className="card__pick" aria-pressed={selected} onClick={onPick}>
        <span className="card__label"><span aria-hidden="true">{icon}</span> {word}</span>{" "}
        <strong className="card__claim">{item.claim}</strong>
        {item.byUser === "wording" && <span className="card__why">Wording changed by you</span>}
        {item.quote ? (
          <q className="strip" data-landing>{item.quote.replace(/\s+/g, " ").trim()}</q>
        ) : kind === "yours" ? (
          <span className="card__why">Not the client’s words</span>
        ) : (
          <span className="card__empty"><span className="gap" data-landing /> To be confirmed</span>
        )}
        {kind === "unclear" && <span className="card__why">{item.reason}</span>}
      </button>
      {kind !== "yours" && <LabelMark status={item.status} />}
      {selected && open === null && (
        <div className="card__tools">
          {kind !== "missing" && <button type="button" className="link" onClick={() => setOpen("edit")}>Edit</button>}
          {(kind === "missing" || kind === "unclear") && <button type="button" className="link" onClick={() => setOpen("settle")}>{kind === "missing" ? "Fill in" : "Settle it"}</button>}
          <button type="button" className="link" onClick={onRemove}>Remove</button>
          {(item.quote || kind === "missing") && <button type="button" className="link show" onClick={onShow}>Show in message</button>}
        </div>
      )}
      {selected && open === "edit" && <WordingForm start={item.claim} label="Wording" action="Save" onSave={(text) => { onReword(text); close(); }} onCancel={close} />}
      {selected && open === "settle" && (
        <WordingForm start={kind === "missing" ? "" : item.claim} label={kind === "missing" ? item.claim : "What was decided?"} action="Save" onSave={(text) => { onSettle(text); close(); }} onCancel={close} />
      )}
    </li>
  );
}
