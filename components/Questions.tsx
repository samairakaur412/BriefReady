"use client";

import { useState } from "react";
import { questionsText, type AskedQuestion } from "@/lib/screen";
import { CopyButton } from "./CopyButton";
import { WordingForm } from "./WordingForm";

type Props = {
  questions: AskedQuestion[];
  onPick: (itemId: string) => void;
  onAnswer: (itemId: string, answer: string) => void;
  onCopied: () => void;
  onBlocked: (text: string) => void;
};

export function Questions({ questions, onPick, onAnswer, onCopied, onBlocked }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  if (questions.length === 0) return <p className="empty">Nothing left to ask. Every item in the brief is settled.</p>;

  function close(itemId: string) {
    setOpen(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-answer="${CSS.escape(itemId)}"]`)?.focus());
  }

  return (
    <>
      <ol className="questions">
        {questions.map(({ text, reason, itemId = "" }, i) => (
          <li key={itemId || i}>
            <button type="button" className="slip" data-slip onClick={() => itemId && onPick(itemId)}>
              <span className="slip__rank" aria-hidden="true">{i + 1}</span>
              <span>
                <span className="slip__text">{text}</span>
                <span className="slip__blocks">{reason}</span>
              </span>
            </button>
            {itemId && (open === itemId ? (
              <WordingForm
                start=""
                label="Your answer"
                action="Save answer"
                onSave={(answer) => {
                  const next = questions[i + 1]?.itemId ?? questions[i - 1]?.itemId ?? "";
                  onAnswer(itemId, answer);
                  close(next);
                }}
                onCancel={() => close(itemId)}
              />
            ) : (
              <button type="button" className="link slip__answer" data-answer={itemId} onClick={() => setOpen(itemId)}>Answer<span className="sr-only">: {text}</span></button>
            ))}
          </li>
        ))}
      </ol>
      <CopyButton className="button button--main button--wide" text={() => questionsText(questions)} onCopied={onCopied} onBlocked={onBlocked}>
        {questions.length === 1 ? "Copy 1 question" : `Copy ${questions.length} questions`}
      </CopyButton>
    </>
  );
}
