"use client";

import { useId, useRef, type FormEvent } from "react";
import { EncryptedText } from "@/components/ui/encrypted-text";
import { ThinkingGirl } from "./ThinkingGirl";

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
    <form className="landing" onSubmit={submit} noValidate>
      <header className="landing__title">
        <h1><EncryptedText text="BriefReady" revealDelayMs={100} flipDelayMs={50} encryptedClassName="opacity-45" revealedClassName="opacity-100" /></h1>
        <p><EncryptedText text="Messy message in. Clear brief out." revealDelayMs={17} flipDelayMs={50} encryptedClassName="opacity-45" revealedClassName="opacity-100" /></p>
      </header>
      <ThinkingGirl />
      <div className="sheet landing__box">
        <label className="sr-only" htmlFor={`${id}-text`}>Paste your client’s message</label>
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
          placeholder="Paste your client’s message here…"
          aria-describedby={`${id}-privacy${error ? ` ${id}-error` : ""} ${id}-count`}
          aria-invalid={error !== null || over > 0}
          rows={1}
        />
        <button type="submit" className="button button--main" disabled={busy}>{retry ? "Try again" : "Check this message"}</button>
        <p className={text ? "note landing__count" : "sr-only"} id={`${id}-count`} data-over={over > 0 || undefined}>
          {over > 0 ? `Too long by ${count(over)} ${over === 1 ? "character" : "characters"}. The limit is ${count(MAX_LENGTH)}.` : `${count(text.length)} of ${count(MAX_LENGTH)} characters`}
        </p>
        {error && <p className="error" id={`${id}-error`} role="alert">{error}</p>}
      </div>
      <div className="landing__foot">
        <button type="button" className="link" disabled={busy} onClick={onSample}>Try a sample</button>
        <p id={`${id}-privacy`}>Your text goes to Google’s Gemini, and people at Google may see it. Take out names and anything private first.</p>
      </div>
    </form>
  );
}
