import type { EditableItem } from "@/lib/edits";
import { summarize } from "@/lib/summary";

/** The short version, above everything else. */
export function Summary({ items }: { items: EditableItem[] }) {
  return (
    <section className="summary" aria-labelledby="summary-title">
      <h2 id="summary-title">What we understood</h2>
      <dl>
        {summarize(items).map(({ title, text }) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
