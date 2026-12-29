"use client";

type Props = { deliverables: string[]; done: ReadonlySet<number>; onToggle: (index: number) => void };

export function Checklist({ deliverables, done, onToggle }: Props) {
  return (
    <section className="list" aria-labelledby="checklist-title">
      <h2 id="checklist-title">Checklist</h2>
      {deliverables.length === 0 ? (
        <p className="note">Nothing to deliver is confirmed yet. Ask the questions above first.</p>
      ) : (
        <>
          <p className="count" role="status">{done.size} of {deliverables.length} done</p>
          <ul>
            {deliverables.map((text, i) => (
              <li key={i}>
                <label className="check">
                  <input type="checkbox" checked={done.has(i)} onChange={() => onToggle(i)} />
                  <span className="check__text">{text}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
