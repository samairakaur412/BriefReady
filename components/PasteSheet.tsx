"use client";

import { useId, useRef, type FormEvent } from "react";

/** The same limit as the API. */
export const MAX_LENGTH = 5000;

interface Props {
  readonly text: string;
  readonly error: string | null;
  /** The last check failed, so the same button now says Try again. */
  readonly retry: boolean;
  readonly busy: boolean;
  readonly onChange: (text: string) => void;
  readonly onCheck: (message: string) => void;
  readonly onSample: () => void;
}

const count = (n: number) => n.toLocaleString("en");

export function PasteSheet({ text, error, retry, busy, onChange, onCheck, onSample }: Props) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const over = text.length - MAX_LENGTH;
  const showCount = text.length > MAX_LENGTH * 0.8;

  function submit(event: FormEvent) {
    event.preventDefault();
    // Read from the box itself, because words typed while the page was still loading are only there.
    const typed = box.current?.value ?? text;
    if (typed !== text) onChange(typed);
    onCheck(typed);
  }

  return (
    <form className="sheet" onSubmit={submit} noValidate>
      <label className="sheet__title" htmlFor={`${id}-text`}>Paste your client’s message</label>
      <textarea
        id={`${id}-text`}
        ref={box}
        className="paste"
        readOnly={busy}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit(event);
        }}
        placeholder="An email, a text, a voice note you typed up. However messy it is."
        aria-describedby={`${id}-privacy${error ? ` ${id}-error` : ""}${showCount ? ` ${id}-count` : ""}`}
        aria-invalid={error !== null || over > 0}
        rows={7}
      />
      {showCount && (
        <p className="note" id={`${id}-count`} data-over={over > 0 || undefined}>
          {over > 0 ? `Too long by ${count(over)} ${over === 1 ? "character" : "characters"}. The limit is ${count(MAX_LENGTH)}.` : `${count(text.length)} of ${count(MAX_LENGTH)} characters`}
        </p>
      )}
      {error && <p className="error" id={`${id}-error`} role="alert">{error}</p>}
      <div className="privacy" id={`${id}-privacy`}>
        <strong>Before you check it</strong>
        <p>
          Your text is sent to Google’s Gemini to be read. Google may use it to improve its products, and people there may see it.
          Take out names and anything private first. BriefReady doesn’t keep a copy after you close this tab.
        </p>
      </div>
      <div className="row">
        <button type="submit" className="button button--main" disabled={busy}>{retry ? "Try again" : "Check this message"}</button>
        <button type="button" className="button" disabled={busy} onClick={onSample}>Try a sample</button>
      </div>
    </form>
  );
}
