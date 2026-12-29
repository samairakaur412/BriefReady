"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import sample from "@/fixtures/sample.json";
import { analyze } from "@/lib/analyzeClient";
import type { AnalyzeResponse } from "@/lib/schema";
import { checklistText, itemsInOrder } from "@/lib/screen";
import { Pen } from "./art";
import { BlockedGuesses } from "./BlockedGuesses";
import { BriefCard, LABELS } from "./BriefCard";
import { Checklist } from "./Checklist";
import { CopyButton } from "./CopyButton";
import { createDeskMotion, type DeskMotion } from "./desk-motion";
import { Letter } from "./Letter";
import { MAX_LENGTH, PasteSheet } from "./PasteSheet";
import { Questions } from "./Questions";

const SAMPLE = sample as AnalyzeResponse;
const NONE: ReadonlySet<number> = new Set();

type Result = { data: AnalyzeResponse; isSample: boolean };

export function BriefReady() {
  const [text, setText] = useState("");
  const [error, setError] = useState<{ text: string; retry: boolean } | null>(null);
  const [loading, setLoading] = useState<"no" | "yes" | "slow">("no");
  const [result, setResult] = useState<Result | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [done, setDone] = useState(NONE);
  const [blockedText, setBlockedText] = useState<string | null>(null);

  const root = useRef<HTMLDivElement>(null);
  const motion = useRef<DeskMotion | null>(null);
  const request = useRef<AbortController | null>(null);
  const briefTitle = useRef<HTMLHeadingElement>(null);

  const view = result ? "result" : loading === "no" ? "paste" : "loading";
  const items = useMemo(() => (result ? itemsInOrder(result.data) : []), [result]);

  useEffect(() => () => request.current?.abort(), []);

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
    setResult(null);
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

  function toggle(index: number) {
    const next = new Set(done);
    if (!next.delete(index)) next.add(index);
    setDone(next);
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
            <button type="button" className="button" onClick={startOver}>New request</button>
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
                <CopyButton text={() => result.data.brief} onBlocked={setBlockedText}>Copy brief</CopyButton>
                <CopyButton text={() => checklistText(result.data.deliverables, done)} onBlocked={setBlockedText}>Copy checklist</CopyButton>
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
                {result.data.confirmed.length} confirmed, {result.data.unclear.length} unclear, {result.data.missing.length} missing
              </p>
              <ul className="cards">
                {items.map((item) => (
                  <BriefCard key={item.id} item={item} selected={selected === item.id} onPick={() => pick(item.id)} onShow={() => void motion.current?.pointTo(item.id, true)} />
                ))}
              </ul>
              <BlockedGuesses items={result.data.blocked} />
            </>
          )}
        </section>

        <section className="ask" aria-labelledby="questions-title">
          <h2 id="questions-title">Questions</h2>
          {result ? (
            <>
              <Questions questions={result.data.questions} items={items} onPick={pickFromQuestion} onCopied={() => motion.current?.gatherQuestions()} onBlocked={setBlockedText} />
              <Checklist deliverables={result.data.deliverables} done={done} onToggle={toggle} />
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
