"use client";

import { useId, useRef, type FormEvent } from "react";
import { EncryptedText } from "@/components/ui/encrypted-text";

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

  function submit(event: FormEvent) {
    event.preventDefault();
    // Read from the box itself, because words typed while the page was still loading are only there.
    const typed = box.current?.value ?? text;
    if (typed !== text) onChange(typed);
    onCheck(typed);
  }

  return (
    <form className="sheet" onSubmit={submit} noValidate>
      <header className="landing-header" style={{ marginBottom: "1.25rem", textAlign: "center" }}>
        <h1
          style={{
            fontSize: "clamp(2.6rem, 11vw, 4rem)",
            fontWeight: 700,
            margin: 0,
          }}
        >
          <EncryptedText
            text="BriefReady"
            revealDelayMs={100}
            flipDelayMs={50}
            encryptedClassName="opacity-45"
            revealedClassName="opacity-100"
          />
        </h1>
        <p style={{ margin: "0.35rem 0 0", opacity: 0.8 }}>
          <EncryptedText
            text="Turn messy client messages into a clear project brief, ranked follow-up questions, and an actionable deliverables checklist."
            revealDelayMs={17}
            flipDelayMs={50}
            encryptedClassName="opacity-45"
            revealedClassName="opacity-100"
          />
        </p>
      </header>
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
        aria-describedby={`${id}-privacy${error ? ` ${id}-error` : ""} ${id}-count`}
        aria-invalid={error !== null || over > 0}
        rows={4}
        style={{ minHeight: "6rem", height: "6rem" }}
      />
      <p className="note" id={`${id}-count`} data-over={over > 0 || undefined}>
        {over > 0 ? `Too long by ${count(over)} ${over === 1 ? "character" : "characters"}. The limit is ${count(MAX_LENGTH)}.` : `${count(text.length)} of ${count(MAX_LENGTH)} characters`}
      </p>
      {error && <p className="error" id={`${id}-error`} role="alert">{error}</p>}
      <p className="note privacy" id={`${id}-privacy`}>Your text goes to Google’s Gemini, and people at Google may see it. Take out names and anything private first.</p>
      <div className="row">
        <button type="submit" className="button button--main" disabled={busy}>{retry ? "Try again" : "Check this message"}</button>
        <button type="button" className="button" disabled={busy} onClick={onSample}>Try a sample</button>
      </div>
    </form>
  );
}
