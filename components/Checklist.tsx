"use client";

import { useRef, useState } from "react";
import type { Row } from "@/lib/edits";
import { WordingForm } from "./WordingForm";

type Props = { rows: Row[]; done: ReadonlySet<string>; onToggle: (id: string) => void; onAdd: (text: string) => void };

export function Checklist({ rows, done, onToggle, onAdd }: Props) {
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const ticked = rows.filter(({ id }) => done.has(id)).length;

  function close() {
    setAdding(false);
    requestAnimationFrame(() => addButton.current?.focus());
  }

  return (
    <section className="list" aria-labelledby="checklist-title">
      <h2 id="checklist-title">Checklist</h2>
      {rows.length === 0 ? (
        <p className="note">Nothing to deliver is confirmed yet. Ask the questions above first, or add your own.</p>
      ) : (
        <>
          <p className="count" role="status">{ticked} of {rows.length} done</p>
          <ul>
            {rows.map(({ id, text, yours }) => (
              <li key={id}>
                <label className="check">
                  <input type="checkbox" checked={done.has(id)} onChange={() => onToggle(id)} />
                  <span className="check__text">{text}{yours && <span className="note check__by">Added by you</span>}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      {adding ? (
        <WordingForm start="" label="New deliverable" action="Add" onSave={(text) => { onAdd(text); close(); }} onCancel={close} />
      ) : (
        <button ref={addButton} type="button" className="link" onClick={() => setAdding(true)}>Add a deliverable</button>
      )}
    </section>
  );
}
