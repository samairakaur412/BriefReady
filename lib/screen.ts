import type { AnalyzeResponse, Item, Question } from "./schema";

export type Segment = {
  text: string;
  start: number;
  ids: string[]; // items whose quote covers this piece, empty for ordinary text
};

/** Cuts the message where quotes start and end, so overlapping quotes can all be marked. */
export function segment(message: string, items: Item[]): Segment[] {
  const quotes = items.flatMap(({ id, evidenceStart: start, evidenceEnd: end }) =>
    start === undefined || end === undefined ? [] : [{ id, start, end }],
  );
  const cuts = [...new Set([0, message.length, ...quotes.flatMap((q) => [q.start, q.end])])].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, i) => {
    const end = cuts[i + 1];
    return { text: message.slice(start, end), start, ids: quotes.filter((q) => q.start <= start && end <= q.end).map((q) => q.id) };
  });
}

/** What the client said in the order they said it, then what they left out. Blocked items are shown apart. */
export function itemsInOrder({ confirmed, unclear, missing }: AnalyzeResponse): Item[] {
  const said = [...confirmed, ...unclear].sort((a, b) => (a.evidenceStart ?? 0) - (b.evidenceStart ?? 0));
  return [...said, ...missing];
}

/** The item a question is about, so choosing the question can point at it. */
export function itemForQuestion(question: Question, items: Item[]): Item | undefined {
  const text = question.text.toLowerCase();
  return items.find((item) =>
    item.status === "missing" ? text.includes(`${item.claim.toLowerCase()}?`) : !!item.quote && text.includes(`"${item.quote.toLowerCase()}"`),
  );
}

export const questionsText = (questions: Question[]) => questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n");

export const checklistText = (deliverables: string[], done: ReadonlySet<number>) =>
  ["DELIVERABLES", "", ...(deliverables.length ? deliverables.map((text, i) => `[${done.has(i) ? "x" : " "}] ${text}`) : ["Nothing confirmed yet"])].join("\n");
