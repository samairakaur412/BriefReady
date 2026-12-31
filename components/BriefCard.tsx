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
  /** The real date behind words such as "within 1 week". */
  due?: string | null;
  selected: boolean;
  onPick: () => void;
  onShow: () => void;
  onReword: (text: string) => void;
  onAnswer: (answer: string) => void;
  onRelabel: (status: "confirmed" | "unclear") => void;
  onRemove: () => void;
};

export function BriefCard({ item, due, selected, onPick, onShow, onReword, onAnswer, onRelabel, onRemove }: Props) {
  const [open, setOpen] = useState<"edit" | "answer" | "label" | null>(null);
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
        {due && !item.claim.includes(due.slice(3)) && <span className="card__why card__due">{due}</span>}
        {!!item.from && <span className="card__why">From the client’s reply</span>}
        {item.labelByUser && kind === "confirmed" && <span className="card__why">Label set by you</span>}
        {kind === "unclear" && <span className="card__why">{(item.reason.startsWith("This wording") && item.ask) || item.reason}</span>}
      </button>
      {kind !== "yours" && <LabelMark status={item.status} />}
      {selected && open === null && (
        <div className="card__tools">
          {kind !== "missing" && <button type="button" className="link" onClick={() => setOpen("edit")}>Edit</button>}
          {(kind === "missing" || kind === "unclear") && <button type="button" className="link" onClick={() => setOpen("answer")}>Answer</button>}
          {item.quote && kind !== "yours" && <button type="button" className="link" onClick={() => setOpen("label")}>Change label</button>}
          <button type="button" className="link" onClick={onRemove}>Remove</button>
          {item.quote && <button type="button" className="link show" onClick={onShow}>{item.from ? "Show in reply" : "Show in message"}</button>}
        </div>
      )}
      {selected && open === "edit" && <WordingForm start={item.claim} label="Wording" action="Save" onSave={(text) => { onReword(text); close(); }} onCancel={close} />}
      {selected && open === "answer" && (
        <WordingForm start="" label={kind === "missing" ? item.claim : `What does “${item.quote}” mean?`} action="Save" onSave={(text) => { onAnswer(text); close(); }} onCancel={close} />
      )}
      {selected && open === "label" && (
        <fieldset className="choices">
          <legend className="sr-only">Label for {item.claim}</legend>
          {(["confirmed", "unclear"] as const).map((status) => (
            <button key={status} type="button" className={`choice choice--${status}`} aria-pressed={item.status === status} onClick={() => { onRelabel(status); close(); }}>
              <span aria-hidden="true">{LABELS[status].icon}</span> {LABELS[status].word}
            </button>
          ))}
          <button type="button" className="link" onClick={close}>Cancel</button>
        </fieldset>
      )}
    </li>
  );
}
