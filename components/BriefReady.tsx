"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import sample from "@/fixtures/sample.json";
import { analyze } from "@/lib/analyzeClient";
import { add, answer, answersToShow, applyReply, askAgain, briefFrom, checklistFrom, checklistText, detailsFrom, isSettled, relabel, remove, replyText, reword, type EditableItem, type Row } from "@/lib/edits";
import { checkSampleReply, SAMPLE_REPLY } from "@/lib/sampleReply";
import type { AnalyzeResponse, Item } from "@/lib/schema";
import { itemsInOrder, questionsToShow } from "@/lib/screen";
import { loadWork, saveWork, type SavedWork } from "@/lib/storage";
import { Pen } from "./art";
import { BlockedGuesses } from "./BlockedGuesses";
import { BriefCard, LABELS } from "./BriefCard";
import { Checklist } from "./Checklist";
import { CopyButton } from "./CopyButton";
import { createDeskMotion, prefersCalm, type DeskMotion } from "./desk-motion";
import { Letter } from "./Letter";
import { MAX_LENGTH, PasteSheet } from "./PasteSheet";
import { GlyphTransition, type GlyphPhase } from "./GlyphTransition";
import { LightTransition } from "./LightTransition";
import { RippleTransition } from "./RippleTransition";

const TRANSITION: "rays" | "glyphs" | "ripple" = "ripple";
const MIN_TRANSITION_MS = 6000;
import { Questions } from "./Questions";
import { ReplyForm } from "./ReplyForm";
import { WordingForm } from "./WordingForm";

const SAMPLE = sample as AnalyzeResponse;
type Result = NonNullable<SavedWork["result"]>;
type ReplyDraft = { text: string; error: string | null; state: "writing" | "reading" | "slow" };
const EMPTY_REPLY: ReplyDraft = { text: "", error: null, state: "writing" };
const nothingToWatch = () => () => { };

/** The server can't know what is saved in the browser, so the first paint is the empty page and saved work follows. */
export function BriefReady() {
  const inBrowser = useSyncExternalStore(nothingToWatch, () => true, () => false);
  return inBrowser ? <Restored key="browser" /> : <Desk key="server" saved={null} />;
}

function Restored() {
  const [saved] = useState<SavedWork | null>(() => {
    const work = loadWork();
    // Words typed while the page was still loading are only in the text box so far.
    const typed = document.querySelector<HTMLTextAreaElement>("[data-view='paste'] textarea")?.value;
    return typed && !work?.result ? { draft: typed, replyDraft: null, result: null } : work;
  });
  return <Desk saved={saved} />;
}

function Desk({ saved }: { saved: SavedWork | null }) {
  const [text, setText] = useState(saved?.draft ?? "");
  const [error, setError] = useState<{ text: string; retry: boolean } | null>(null);
  const [loading, setLoading] = useState<"no" | "yes" | "slow">("no");
  /** Everything on the desk. Every change makes a new one, so undo only has to put an old one back. */
  const [result, setResult] = useState<Result | null>(saved?.result ?? null);
  const [run, setRun] = useState(0);
  const [undo, setUndo] = useState<{ text: string; action: string; back: () => void } | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmingNew, setConfirmingNew] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [blockedText, setBlockedText] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<ReplyDraft | null>(saved?.replyDraft == null ? null : { ...EMPTY_REPLY, text: saved.replyDraft });
  const [arrived, setArrived] = useState<string[] | null>(null);
  const [stored, setStored] = useState<{ work: SavedWork; ok: boolean } | null>(null);
  const [glyphPhase, setGlyphPhase] = useState<GlyphPhase>("hidden");
  const glyphTimers = useRef<number[]>([]);

  const root = useRef<HTMLDivElement>(null);
  const motion = useRef<DeskMotion | null>(null);
  const request = useRef<AbortController | null>(null);
  const latest = useRef(result);
  const briefTitle = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const replyButton = useRef<HTMLButtonElement>(null);

  const view = result ? "result" : loading === "no" ? "paste" : "loading";
  const items: EditableItem[] = useMemo(() => result?.items ?? [], [result]);
  const questions = useMemo(() => questionsToShow(items), [items]);
  const rows = checklistFrom(items, result?.hidden);

  const questionFor = (id: string) => questions.find(({ itemId }) => itemId === id)?.text;

  // ---------- Saving ----------

  const reply = replyDraft?.text ?? null;
  const work = useMemo<SavedWork>(() => ({ draft: text, replyDraft: reply, result }), [text, reply, result]);
  useEffect(() => {
    const timer = setTimeout(() => setStored({ work, ok: saveWork(work) }), 250);
    const now = () => void saveWork(work);
    window.addEventListener("pagehide", now);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", now);
    };
  }, [work]);

  // ---------- The pen ----------

  useEffect(() => () => {
    request.current?.abort();
    glyphTimers.current.forEach((id) => clearTimeout(id));
    glyphTimers.current = [];
  }, []);
  useLayoutEffect(() => { latest.current = result; }, [result]);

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
    if (!latest.current) return;
    if (run === 0) {
      // Saved work after a refresh: nobody pressed anything, so respect a computer that asks for less movement.
      if (!prefersCalm()) void motion.current?.replay();
      return;
    }
    window.scrollTo({ top: 0, behavior: "instant" });
    briefTitle.current?.focus({ preventScroll: true });
    void motion.current?.replay();
  }, [run]);

  useLayoutEffect(() => {
    if (!arrived) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    briefTitle.current?.focus({ preventScroll: true });
    void motion.current?.playReply(arrived);
  }, [arrived]);

  // ---------- Checking a message ----------

  function show(data: AnalyzeResponse, isSample: boolean) {
    setResult({ letters: [data.originalRequest], isSample, items: itemsInOrder(data), blocked: data.blocked, done: [], hidden: [], edited: false, answered: [] });
    setRun((n) => n + 1);
    clearNotices();
    setReplyDraft(null);
    setArrived(null);
    setError(null);
  }

  function clearNotices() {
    setUndo(null);
    setAdding(false);
    setConfirmingNew(false);
    setSelected(null);
    setBlockedText(null);
  }

  function clearGlyphTimers() {
    glyphTimers.current.forEach((id) => clearTimeout(id));
    glyphTimers.current = [];
  }

  async function check(message: string) {
    if (!message.trim()) return setError({ text: "Paste your client’s message first.", retry: false });
    if (message.length > MAX_LENGTH) return setError({ text: `Shorten it to ${MAX_LENGTH.toLocaleString("en")} characters or fewer.`, retry: false });
    request.current?.abort();
    clearGlyphTimers();
    const current = new AbortController();
    request.current = current;
    setError(null);
    setLoading("yes");

    const reducedMotion = prefersCalm();
    const fadeInMs = TRANSITION === "glyphs" ? 200 : 150;
    setGlyphPhase(reducedMotion ? "hold" : "in");
    if (!reducedMotion) {
      glyphTimers.current.push(window.setTimeout(() => setGlyphPhase("hold"), fadeInMs));
    }

    const minWait = reducedMotion
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
        glyphTimers.current.push(window.setTimeout(resolve, MIN_TRANSITION_MS));
      });

    const slow = window.setTimeout(() => setLoading("slow"), 6000);
    glyphTimers.current.push(slow);

    const [found] = await Promise.all([analyze(message, current.signal), minWait]);
    clearTimeout(slow);
    if (current.signal.aborted) return;

    setLoading("no");
    if (!found.ok) {
      clearGlyphTimers();
      setGlyphPhase("hidden");
      setError({ text: found.message, retry: true });
      return;
    }

    show(found.data, false);
    if (reducedMotion) {
      setGlyphPhase("hidden");
    } else {
      setGlyphPhase("out");
      glyphTimers.current.push(window.setTimeout(() => setGlyphPhase("hidden"), 300));
    }
  }

  function stop() {
    request.current?.abort();
    clearGlyphTimers();
    setGlyphPhase("hidden");
    setLoading("no");
  }

  function startOver() {
    if ((result?.edited || replyDraft?.text) && !confirmingNew) return setConfirmingNew(true);
    request.current?.abort();
    setResult(null);
    setReplyDraft(null);
    setText("");
    clearNotices();
  }

  // ---------- The client's reply ----------

  function addReply(words: string, data: AnalyzeResponse) {
    const before = latest.current;
    if (!before) return;
    const from = before.letters.length;
    const outcome = applyReply(before.items, data, from, questionFor);
    const blocked = data.blocked.map((item) => ({ ...item, id: `reply-${from}-${item.id}` }));
    setResult({ ...before, letters: [...before.letters, words], items: outcome.items, answered: [...before.answered, ...outcome.answered], blocked: [...before.blocked, ...blocked], edited: true });
    clearNotices();
    setReplyDraft(null);
    setArrived(outcome.changed);
    setUndo({ text: replyText(outcome.changed.length, outcome.answered.length), action: "Undo reply", back: () => { setResult(before); setReplyDraft({ ...EMPTY_REPLY, text: words }); } });
  }

  async function sendReply() {
    if (!replyDraft) return;
    const { text: words } = replyDraft;
    const fail = (why: string) => setReplyDraft({ text: words, error: why, state: "writing" });
    if (!words.trim()) return fail("Paste your client’s reply first.");
    if (words.length > MAX_LENGTH) return fail(`Shorten it to ${MAX_LENGTH.toLocaleString("en")} characters or fewer.`);
    const current = new AbortController();
    request.current = current;
    setReplyDraft({ text: words, error: null, state: "reading" });
    const slow = setTimeout(() => setReplyDraft((draft) => draft && { ...draft, state: "slow" }), 6000);
    const found = await analyze(words, current.signal);
    clearTimeout(slow);
    if (current.signal.aborted) return;
    if (found.ok) addReply(words, found.data);
    else fail(found.message);
  }

  function stopReply() {
    request.current?.abort();
    setReplyDraft((draft) => draft && { ...draft, state: "writing" });
  }

  // ---------- Editing ----------

  function update(change: Partial<Result>) {
    if (!result) return;
    setResult({ ...result, ...change, edited: true });
    setUndo(null);
  }
  const change = (next: EditableItem[]) => { if (next !== items) update({ items: next }); };
  const addNew = (words: string, category: Item["category"]) => change(add(items, `yours-${crypto.randomUUID()}`, words, category));

  /** Also changes an answer already given: it starts again from the item as it was when asked. */
  function answerItem(id: string, words: string) {
    if (!result || !words.trim()) return;
    const old = result.answered.find(({ before }) => before.id === id);
    const before = old?.before ?? items.find((item) => item.id === id);
    const question = old?.question ?? questionFor(id);
    if (!before) return;
    const [settled] = answer([before], id, words);
    const others = result.answered.filter((one) => one !== old);
    update({
      items: items.map((item) => (item.id === id ? settled : item)),
      answered: old ? result.answered : question ? [...others, { question, before, itemId: id }] : others,
    });
  }

  function askItAgain(id: string) {
    const old = result?.answered.find(({ before }) => before.id === id);
    if (result && old) update({ items: askAgain(items, old), answered: result.answered.filter((one) => one !== old) });
  }

  function removeItem(item: EditableItem) {
    change(remove(items, item.id));
    setUndo({ text: `Removed “${item.claim}”.`, action: "Undo", back: () => setResult(result) });
    setSelected(null);
    requestAnimationFrame(() => undoButton.current?.focus());
  }

  /** The client's items leave only the checklist. The user's own leave the brief too. */
  function deleteRow({ id, yours }: Row) {
    const item = items.find((one) => one.id === id);
    update(yours ? { items: remove(items, id) } : { hidden: [...(result?.hidden ?? []), id] });
    return () => setResult((now) => now && {
      ...now,
      hidden: now.hidden.filter((one) => one !== id),
      items: item && !now.items.some((one) => one.id === id) ? [...now.items, item] : now.items,
    });
  }

  function toggle(id: string) {
    const done = result?.done ?? [];
    update({ done: done.includes(id) ? done.filter((one) => one !== id) : [...done, id] });
  }

  function closeAdding() {
    setAdding(false);
    requestAnimationFrame(() => addButton.current?.focus());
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

  const isSaved = stored?.work === work && (result !== null || text !== "");

  return (
    <div className="app" ref={root} data-view={view}>
      {view !== "paste" && (
        <header className="top">
          <h1>BriefReady</h1>
          <p className="top__notice">
            {!result ? "See what your client said, what’s vague, and what nobody has decided." : result.isSample ? "Sample results. No AI was used." : ""}
          </p>
          {result && (
            <>
              <button type="button" className="button" onClick={() => void motion.current?.replay()}>Replay</button>
              <button type="button" className="button" onClick={startOver} onBlur={() => setConfirmingNew(false)}>{confirmingNew ? "Discard your changes?" : "New request"}</button>
            </>
          )}
        </header>
      )}
      {isSaved && !stored.ok && <p className="outcome" role="alert">Your work isn’t being saved, because this browser is blocking storage or it’s full. Copy anything you need before you leave.</p>}

      <main className="desk" style={view === "paste" ? { display: "flex", justifyContent: "center" } : undefined}>
        <div className="desk__letter" style={view === "paste" ? { width: "100%", maxWidth: "40rem" } : undefined}>
          {result ? (
            result.letters.map((words, from, { length }) => <Letter key={from} message={words} items={items} onPick={pick} from={from} total={length} />)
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

        {view !== "paste" && (
          <>
            <section aria-labelledby="brief-title">
              <div className="bar">
                <h2 id="brief-title" ref={briefTitle} tabIndex={-1}>Brief</h2>
                {result && (
                  <>
                    <CopyButton text={() => briefFrom(items)} onBlocked={setBlockedText}>Copy brief</CopyButton>
                    <CopyButton text={() => checklistText(items, result.hidden, result.done)} onBlocked={setBlockedText}>Copy checklist</CopyButton>
                  </>
                )}
              </div>
              {view === "loading" && (
                <>
                  <div className="blanks" aria-hidden="true"><span /><span /><span /><span /></div>
                  <button type="button" className="button" onClick={stop}>Stop and edit the message</button>
                </>
              )}
              {result && (
                <>
                  {undo?.action === "Undo reply" && <UndoNote {...undo} className="outcome" onDone={() => setUndo(null)} />}
                  {blockedText !== null && (
                    <div className="blocked" role="alert">
                      <label htmlFor="blocked-text">Your browser blocked copying. Copy the text from here instead.</label>
                      <textarea id="blocked-text" readOnly rows={6} value={blockedText} onFocus={(event) => event.target.select()} />
                      <button type="button" className="link" onClick={() => setBlockedText(null)}>Close</button>
                    </div>
                  )}
                  <p className="progress">{items.filter(isSettled).length} of {items.length} settled{isSaved && stored.ok && <span className="note" data-saved> · Saved</span>}</p>
                  <p className="hint">Click a card to edit, answer or remove it.</p>
                  <ul className="cards">
                    {items.map((item) => (
                      <BriefCard
                        key={item.id}
                        item={item}
                        selected={selected === item.id}
                        onPick={() => pick(item.id)}
                        onShow={() => void motion.current?.pointTo(item.id, true)}
                        onReword={(words) => change(reword(items, item.id, words))}
                        onAnswer={(words) => answerItem(item.id, words)}
                        onRelabel={(status) => change(relabel(items, item.id, status))}
                        onRemove={() => removeItem(item)}
                      />
                    ))}
                  </ul>
                  {undo?.action === "Undo" && <UndoNote {...undo} className="note removed" button={undoButton} onDone={() => { setUndo(null); briefTitle.current?.focus(); }} />}
                  {adding ? (
                    <WordingForm start="" label="Something you know, in your words" action="Add to brief" onSave={(words) => { addNew(words, "constraint"); closeAdding(); }} onCancel={closeAdding} />
                  ) : (
                    <button type="button" ref={addButton} className="link add" onClick={() => { setAdding(true); setSelected(null); }}>Add an item</button>
                  )}
                  <BlockedGuesses items={result.blocked} />
                </>
              )}
            </section>

            <section className="ask" aria-labelledby="questions-title">
              <h2 id="questions-title">Questions</h2>
              {result ? (
                <>
                  <Questions
                    questions={questions}
                    onPick={pickFromQuestion}
                    answers={answersToShow(result.answered, items)}
                    onAnswer={answerItem}
                    onAskAgain={askItAgain}
                    onCopied={() => motion.current?.gatherQuestions()}
                    onBlocked={setBlockedText}
                  />
                  {replyDraft ? (
                    <ReplyForm
                      {...replyDraft}
                      isSample={result.isSample && result.letters.length === 1}
                      onChange={(words) => setReplyDraft({ ...EMPTY_REPLY, text: words })}
                      onSend={() => void sendReply()}
                      onSample={() => addReply(SAMPLE_REPLY, checkSampleReply())}
                      onStop={stopReply}
                      onCancel={() => { setReplyDraft(null); requestAnimationFrame(() => replyButton.current?.focus()); }}
                    />
                  ) : (
                    <button ref={replyButton} type="button" className="button button--wide reply-open" onClick={() => setReplyDraft(EMPTY_REPLY)}>
                      {result.letters.length > 1 ? "Add another reply" : "Add their reply"}
                    </button>
                  )}
                  <Checklist
                    key={run}
                    rows={rows}
                    details={detailsFrom(items)}
                    done={result.done}
                    onToggle={toggle}
                    onAdd={(words) => addNew(words, "deliverable")}
                    onRename={(id, words) => change(reword(items, id, words))}
                    onDelete={deleteRow}
                  />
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
          </>
        )}
      </main>
      <p className={view === "loading" ? "reading" : "sr-only"} role="status">
        {view === "loading" ? (loading === "slow" ? "Still reading. This can take up to a minute." : "Reading the message…") : ""}
      </p>
      <Pen />
      {TRANSITION === "ripple" ? (
        <RippleTransition phase={glyphPhase} slow={loading === "slow"} onStop={stop} />
      ) : TRANSITION === "rays" ? (
        <LightTransition phase={glyphPhase} slow={loading === "slow"} onStop={stop} />
      ) : (
        <GlyphTransition phase={glyphPhase} slow={loading === "slow"} onStop={stop} />
      )}
    </div>
  );
}

type UndoProps = { text: string; action: string; back: () => void; className: string; onDone: () => void; button?: React.Ref<HTMLButtonElement> };

function UndoNote({ text, action, back, className, onDone, button }: UndoProps) {
  return (
    <p className={className} role="status">
      {text} <button type="button" ref={button} className="link" onClick={() => { back(); onDone(); }}>{action}</button>
    </p>
  );
}

/** Shown before anything is pasted: what the three labels mean. */
function Guide() {
  const meanings = [
    ["confirmed", "The client said it, and you’ll see their exact words."],
    ["unclear", "They said it, but it could mean anything."],
    ["missing", "They never said it, so there’s a gap to fill."],
  ] as const;
  return (
    <ul className="cards guide">
      {meanings.map(([status, meaning]) => (
        <li key={status} className={`card card--${status}`}>
          <span className="card__label"><span aria-hidden="true">{LABELS[status].icon}</span> {LABELS[status].word}</span>
          <span className="guide__text">{meaning}</span>
        </li>
      ))}
    </ul>
  );
}
