import type { EditableItem } from "@/lib/edits";
import { summaryText } from "@/lib/summary";

/** The whole request in two or three sentences, next to the checklist. */
export function Summary({ items }: { items: EditableItem[] }) {
  return (
    <section className="summary" aria-labelledby="summary-title">
      <h2 id="summary-title">Summary</h2>
      <p>{summaryText(items)}</p>
    </section>
  );
}
