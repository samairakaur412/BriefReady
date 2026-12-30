"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Props = { start: string; label: string; action: string; onSave: (text: string) => void; onCancel: () => void };

export function WordingForm({ start, label, action, onSave, onCancel }: Props) {
  const [text, setText] = useState(start);
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
    form.current?.scrollIntoView({ block: "nearest" });
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (text.trim()) onSave(text);
    else input.current?.focus();
  }

  return (
    <form ref={form} className="wording" onSubmit={submit} onKeyDown={(event) => { if (event.key === "Escape") onCancel(); }}>
      <label>
        <span className="wording__label">{label}</span>
        <input ref={input} value={text} maxLength={200} onChange={(event) => setText(event.target.value)} />
      </label>
      <div className="row">
        <button type="submit" className="button">{action}</button>
        <button type="button" className="link" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
