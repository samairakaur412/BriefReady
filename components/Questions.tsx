"use client";

import type { Item, Question } from "@/lib/schema";
import { itemForQuestion, questionsText } from "@/lib/screen";
import { CopyButton } from "./CopyButton";

type Props = {
  questions: Question[];
  items: Item[];
  onPick: (itemId: string) => void;
  onCopied: () => void;
  onBlocked: (text: string) => void;
};

export function Questions({ questions, items, onPick, onCopied, onBlocked }: Props) {
  if (questions.length === 0) return <p className="empty">Nothing left to ask. Every item in the brief is confirmed.</p>;
  return (
    <>
      <ol className="questions">
        {questions.map((question) => (
          <li key={question.priority}>
            <button type="button" className="slip" data-slip onClick={() => { const item = itemForQuestion(question, items); if (item) onPick(item.id); }}>
              <span className="slip__rank" aria-hidden="true">{question.priority}</span>
              <span>
                <span className="slip__text">{question.text}</span>
                <span className="slip__why">{question.reason}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <CopyButton className="button button--main button--wide" text={() => questionsText(questions)} onCopied={onCopied} onBlocked={onBlocked}>
        {questions.length === 1 ? "Copy 1 question" : `Copy ${questions.length} questions`}
      </CopyButton>
    </>
  );
}
