"use client";

import { useEffect, useId, useRef, type FormEvent } from "react";
import { MAX_LENGTH } from "./PasteSheet";

interface Props {
  readonly text: string;
  readonly error: string | null;
  readonly state: "writing" | "reading" | "slow";
  readonly isSample: boolean;
  readonly onChange: (text: string) => void;
  readonly onSend: () => void;
  readonly onSample: () => void;
  readonly onStop: () => void;
  readonly onCancel: () => void;
}

export function ReplyForm({ text, error, state, isSample, onChange, onSend, onSample, onStop, onCancel }: Props) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const reading = state !== "writing";
  const over = text.length - MAX_LENGTH;

  useEffect(() => {
    if (reading) return;
    box.current?.focus({ preventScroll: true });
    form.current?.scrollIntoView({ block: "nearest" });
  }, [reading]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!reading) onSend();
  }

  return (
    <form ref={form} className="reply" onSubmit={submit} noValidate onKeyDown={(event) => {
      if (event.key === "Escape" && !reading) onCancel();
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit(event);
    }}>
      <label className="reply__title" htmlFor={`${id}-text`}>Paste your client’s reply</label>
      <textarea
        ref={box}
        id={`${id}-text`}
        className="paste paste--reply"
        value={text}
        readOnly={reading}
        rows={5}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={`${id}-privacy${error ? ` ${id}-error` : ""}${over > 0 ? ` ${id}-over` : ""}`}
        aria-invalid={error !== null || over > 0}
      />
      {over > 0 && <p className="note" data-over id={`${id}-over`}>Too long by {over.toLocaleString("en")} {over === 1 ? "character" : "characters"}. The limit is {MAX_LENGTH.toLocaleString("en")}.</p>}
      {error && <p className="error" id={`${id}-error`} role="alert">{error}</p>}
      <p className="note reply__privacy" id={`${id}-privacy`}>
        The reply goes to Google’s Gemini with the earlier messages and questions, on the same terms as before. Take out names and anything private first.
      </p>
      <p role="status" className="reply__status">
        {state === "reading" && "Reading the reply…"}
        {state === "slow" && "Still reading. This can take up to a minute."}
      </p>
      <div className="row">
        {reading ? (
          // The keys stop React turning this button into the submit button mid-click, which would send the reply again.
          <button key="stop" type="button" className="button" onClick={onStop}>Stop</button>
        ) : (
          <>
            <button key="send" type="submit" className="button button--main">Update the brief</button>
            {isSample && <button type="button" className="button" onClick={onSample}>Try a sample reply</button>}
            <button type="button" className="link" onClick={onCancel}>Cancel</button>
          </>
        )}
      </div>
    </form>
  );
}
