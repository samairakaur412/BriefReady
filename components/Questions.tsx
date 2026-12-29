"use client";

import { useState } from "react";
import type { ShownAnswer } from "@/lib/edits";
import { questionsText, type AskedQuestion } from "@/lib/screen";
import { CopyButton } from "./CopyButton";
import { WordingForm } from "./WordingForm";

type Props = {
  questions: AskedQuestion[];
  answers: ShownAnswer[];
  onPick: (itemId: string) => void;
  onAnswer: (itemId: string, answer: string) => void;
  onAskAgain: (id: string) => void;
  onCopied: () => void;
  onBlocked: (text: string) => void;
};

export function Questions({ questions, answers, onPick, onAnswer, onAskAgain, onCopied, onBlocked }: Props) {
  const [open, setOpen] = useState<string | null>(null);

  function close(itemId: string) {
    setOpen(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-answer="${CSS.escape(itemId)}"]`)?.focus());
  }

  return (
    <>
      {questions.length === 0 ? (
        <p className="empty">Nothing left to ask. Every item in the brief is settled.</p>
      ) : (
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
      )}
      {answers.length > 0 && (
        <details className="answered" open>
          <summary>Answered ({answers.length})</summary>
          <ul>
            {answers.map(({ id, question, answer, byClient }) => (
              <li key={id}>
                <p className="answered__question">{question}</p>
                {open === id ? (
                  <WordingForm start={answer} label="Your answer" action="Save answer" onSave={(words) => { onAnswer(id, words); close(id); }} onCancel={() => close(id)} />
                ) : (
                  <>
                    <p className="answered__answer">{byClient ? <q>{answer}</q> : answer}</p>
                    <p className="answered__by">{byClient ? "Answered by the client" : "Answered by you"}</p>
                    <div className="row">
                      {!byClient && <button type="button" className="link" data-answer={id} onClick={() => setOpen(id)}>Change answer<span className="sr-only">: {question}</span></button>}
                      <button type="button" className="link" onClick={() => { onAskAgain(id); close(id); }}>Ask again<span className="sr-only">: {question}</span></button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
