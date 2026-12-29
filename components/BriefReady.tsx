"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import sample from "@/fixtures/sample.json";
import { analyze } from "@/lib/analyzeClient";
import { add, briefFrom, checklistFrom, checklistText, isYours, questionsFrom, remove, reword, settle, type EditableItem } from "@/lib/edits";
import type { AnalyzeResponse, Item } from "@/lib/schema";
import { itemsInOrder } from "@/lib/screen";
import { Pen } from "./art";
import { BlockedGuesses } from "./BlockedGuesses";
import { BriefCard, LABELS } from "./BriefCard";
import { Checklist } from "./Checklist";
import { CopyButton } from "./CopyButton";
import { createDeskMotion, type DeskMotion } from "./desk-motion";
import { Letter } from "./Letter";
import { MAX_LENGTH, PasteSheet } from "./PasteSheet";
import { Questions } from "./Questions";
import { WordingForm } from "./WordingForm";

const SAMPLE = sample as AnalyzeResponse;
const NONE: ReadonlySet<string> = new Set();

type Result = { data: AnalyzeResponse; isSample: boolean };

export function BriefReady() {
  const [text, setText] = useState("");
  const [error, setError] = useState<{ text: string; retry: boolean } | null>(null);
  const [loading, setLoading] = useState<"no" | "yes" | "slow">("no");
  const [result, setResult] = useState<Result | null>(null);
  const [items, setItems] = useState<EditableItem[]>([]);
  /** The brief before the last removal, so it can be undone. */
  const [removed, setRemoved] = useState<{ claim: string; before: EditableItem[] } | null>(null);
  const [adding, setAdding] = useState(false);
  const [edited, setEdited] = useState(false);
  const [confirmingNew, setConfirmingNew] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [done, setDone] = useState(NONE);
  const [blockedText, setBlockedText] = useState<string | null>(null);

  const root = useRef<HTMLDivElement>(null);
  const motion = useRef<DeskMotion | null>(null);
  const request = useRef<AbortController | null>(null);
  const briefTitle = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);

  const view = result ? "result" : loading === "no" ? "paste" : "loading";
  const questions = useMemo(() => questionsFrom(items), [items]);
  const rows = useMemo(() => checklistFrom(items), [items]);
  const count = (status: Item["status"]) => items.filter((item) => item.status === status && !isYours(item)).length;
  const yours = items.filter(isYours).length;

  useEffect(() => () => request.current?.abort(), []);

  // Nothing is stored, so a refresh would lose the user's changes. The browser asks first.
  useEffect(() => {
    if (!edited) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [edited]);

  useLayoutEffect(() => {
    if (!root.current) return;
    const current = createDeskMotion(root.current);
    motion.current = current;
    current.settle();
    let width = root.current.clientWidth;
    const onResize = new ResizeObserver(([entry]) => {
      const next = Math.round(entry?.contentRect.width ?? width);
      // A scrollbar that comes or goes isn't a new window size, and must not cut the pen short.
      if (Math.abs(next - width) <= 24) return current.rest();
      width = next;
      current.settle();
    });
    onResize.observe(root.current);
    const letter = root.current.querySelector(".desk__letter");
    const onLetterResize = new ResizeObserver(() => current.rest());
    if (letter) onLetterResize.observe(letter);
    // On wide screens the letter stays in view while the page scrolls, so the pen has to follow.
    const onScroll = () => current.rest();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      onResize.disconnect();
      onLetterResize.disconnect();
      current.destroy();
    };
  }, []);

  // Before the first paint of new results, so they are never seen without the pen.
  useLayoutEffect(() => {
    if (!result) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    briefTitle.current?.focus({ preventScroll: true });
    void motion.current?.replay();
  }, [result]);

  function show(data: AnalyzeResponse, isSample: boolean) {
    setResult({ data, isSample });
    setItems(itemsInOrder(data));
    setRemoved(null);
    setAdding(false);
    setEdited(false);
    setConfirmingNew(false);
    setSelected(null);
    setDone(NONE);
    setBlockedText(null);
    setError(null);
  }

  async function check(message: string) {
    if (!message.trim()) return setError({ text: "Paste your client’s message first.", retry: false });
    if (message.length > MAX_LENGTH) return setError({ text: `Shorten it to ${MAX_LENGTH.toLocaleString("en")} characters or fewer.`, retry: false });
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    setError(null);
    setLoading("yes");
    const slow = setTimeout(() => setLoading("slow"), 6000);
    const answer = await analyze(message, current.signal);
    clearTimeout(slow);
    if (current.signal.aborted) return;
    setLoading("no");
    if (answer.ok) show(answer.data, false);
    else setError({ text: answer.message, retry: true });
  }

  function stop() {
    request.current?.abort();
    setLoading("no");
  }

  function startOver() {
    if (edited && !confirmingNew) return setConfirmingNew(true);
    setResult(null);
    setEdited(false);
    setConfirmingNew(false);
    setText("");
  }

  const pick = useCallback((id: string) => {
    setSelected(id);
    // Wait for the selected card to grow, so the pen aims at the final layout.
    requestAnimationFrame(() => void motion.current?.pointTo(id));
  }, []);

  function pickFromQuestion(id: string) {
    pick(id);
    requestAnimationFrame(() => root.current?.querySelector(`[data-item="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" }));
  }

  function change(next: EditableItem[]) {
    if (next === items) return;
    setItems(next);
    setRemoved(null);
    setEdited(true);
  }

  function addNew(text: string, category: Item["category"]) {
    change(add(items, `yours-${crypto.randomUUID()}`, text, category));
  }

  function removeItem(item: EditableItem) {
    change(remove(items, item.id));
    setRemoved({ claim: item.claim, before: items });
    setSelected(null);
    requestAnimationFrame(() => undoButton.current?.focus());
  }

  function closeAdding() {
    setAdding(false);
    requestAnimationFrame(() => addButton.current?.focus());
  }

  function toggle(id: string) {
    const next = new Set(done);
    if (!next.delete(id)) next.add(id);
    setDone(next);
    setEdited(true);
  }

  return (
    <div className="app" ref={root} data-view={view}>
      <header className="top">
        <h1>BriefReady</h1>
        <p className="top__notice">
          {!result ? "See what your client said, what’s vague, and what nobody has decided." : result.isSample ? "Sample results. No AI was used." : "AI draft, please review."}
        </p>
        {result && (
          <>
            <button type="button" className="button" onClick={() => void motion.current?.replay()}>Replay</button>
            <button type="button" className="button" onClick={startOver} onBlur={() => setConfirmingNew(false)}>{confirmingNew ? "Discard your changes?" : "New request"}</button>
          </>
        )}
      </header>

      <main className="desk">
        <div className="desk__letter">
          {result ? (
            <Letter message={result.data.originalRequest} items={items} onPick={pick} />
          ) : (
            <PasteSheet
              text={text}
              error={error?.text ?? null}
              retry={error?.retry ?? false}
              busy={loading !== "no"}
              onChange={(next) => { setText(next); setError(null); }}
              onCheck={(message) => void check(message)}
              onSample={() => show(SAMPLE, true)}
            />
          )}
          <div className="tray" data-tray />
        </div>

        <section aria-labelledby="brief-title">
          <div className="bar">
            <h2 id="brief-title" ref={briefTitle} tabIndex={-1}>Brief</h2>
            {result && (
              <>
                <CopyButton text={() => briefFrom(items)} onBlocked={setBlockedText}>Copy brief</CopyButton>
                <CopyButton text={() => checklistText(rows, done)} onBlocked={setBlockedText}>Copy checklist</CopyButton>
              </>
            )}
          </div>
          {view === "paste" && <Guide />}
          {view === "loading" && (
            <>
              <div className="blanks" aria-hidden="true"><span /><span /><span /><span /></div>
              <button type="button" className="button" onClick={stop}>Stop and edit the message</button>
            </>
          )}
          {result && (
            <>
              {blockedText !== null && (
                <div className="blocked" role="alert">
                  <label htmlFor="blocked-text">Your browser blocked copying. Copy the text from here instead.</label>
                  <textarea id="blocked-text" readOnly rows={6} value={blockedText} onFocus={(event) => event.target.select()} />
                  <button type="button" className="link" onClick={() => setBlockedText(null)}>Close</button>
                </div>
              )}
              <p className="progress" role="status">
                {count("confirmed")} confirmed, {count("unclear")} unclear, {count("missing")} missing{yours > 0 && `, ${yours} added by you`}
              </p>
              <ul className="cards">
                {items.map((item) => (
                  <BriefCard
                    key={item.id}
                    item={item}
                    selected={selected === item.id}
                    onPick={() => pick(item.id)}
                    onShow={() => void motion.current?.pointTo(item.id, true)}
                    onReword={(text) => change(reword(items, item.id, text))}
                    onSettle={(answer) => change(settle(items, item.id, answer))}
                    onRemove={() => removeItem(item)}
                  />
                ))}
              </ul>
              {removed && (
                <p className="note removed" role="status">
                  Removed “{removed.claim}”.{" "}
                  <button type="button" ref={undoButton} className="link" onClick={() => { setItems(removed.before); setRemoved(null); briefTitle.current?.focus(); }}>Undo</button>
                </p>
              )}
              {adding ? (
                <WordingForm start="" label="Something you know, in your words" action="Add to brief" onSave={(text) => { addNew(text, "constraint"); closeAdding(); }} onCancel={closeAdding} />
              ) : (
                <button type="button" ref={addButton} className="link add" onClick={() => { setAdding(true); setSelected(null); }}>Add an item</button>
              )}
              <BlockedGuesses items={result.data.blocked} />
            </>
          )}
        </section>

        <section className="ask" aria-labelledby="questions-title">
          <h2 id="questions-title">Questions</h2>
          {result ? (
            <>
              <Questions questions={questions} items={items} onPick={pickFromQuestion} onCopied={() => motion.current?.gatherQuestions()} onBlocked={setBlockedText} />
              <Checklist rows={rows} done={done} onToggle={toggle} onAdd={(text) => addNew(text, "deliverable")} />
            </>
          ) : (
            <>
              <p className="empty">{view === "loading" ? "They’ll be here in a moment." : "What to ask your client, most important first, ready to copy."}</p>
              <ol className="questions questions--blank" aria-hidden="true">
                {[1, 2, 3].map((rank) => <li key={rank}><span className="slip"><span className="slip__rank">{rank}</span><span className="slip__lines" /></span></li>)}
              </ol>
            </>
          )}
        </section>
      </main>
      <p className={view === "loading" ? "reading" : "sr-only"} role="status">
        {view === "loading" ? (loading === "slow" ? "Still reading. This can take up to a minute." : "Reading the message…") : ""}
      </p>
      <Pen />
    </div>
  );
}

/** Shown before anything is pasted: what the three labels mean. */
function Guide() {
  const rows = [
    ["confirmed", "The client said it, and you’ll see their exact words."],
    ["unclear", "They said it, but it could mean anything."],
    ["missing", "They never said it, so there’s a gap to fill."],
  ] as const;
  return (
    <ul className="cards guide">
      {rows.map(([status, meaning]) => (
        <li key={status} className={`card card--${status}`}>
          <span className="card__label"><span aria-hidden="true">{LABELS[status].icon}</span> {LABELS[status].word}</span>
          <span className="guide__text">{meaning}</span>
        </li>
      ))}
    </ul>
  );
}
