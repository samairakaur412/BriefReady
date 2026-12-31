"use client";

import { useEffect, useRef } from "react";
import type { GlyphPhase } from "./GlyphTransition";

type Props = { phase: GlyphPhase; slow: boolean; onStop: () => void };

/** The book turns its pages from the moment a message is sent until the results are ready. */
export function BookTransition({ phase, slow, onStop }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const showing = phase !== "hidden";
  const waiting = phase === "in" || phase === "hold";

  useEffect(() => {
    const book = video.current;
    if (!book) return;
    if (!showing) return book.pause();
    book.currentTime = 0;
    // If the browser refuses to play it, the first picture stays.
    book.play().catch(() => {});
  }, [showing]);

  // The panel, not the button: a held Enter key would press Stop straight away.
  useEffect(() => {
    if (waiting) panel.current?.focus();
  }, [waiting]);

  // Always on the page, only hidden, so the video is loaded before it is needed.
  return (
    <div ref={panel} className="book-overlay" data-phase={phase} hidden={!showing} role="dialog" aria-modal="true" aria-label="Checking your message" tabIndex={-1}>
      <video ref={video} className="book-overlay__video" src="/loading-book.mp4" poster="/loading-book.jpg" muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1} />
      <p role="status">{!waiting ? "" : slow ? "Still reading. This can take up to a minute." : "Reading the message…"}</p>
      <button type="button" className="button" onClick={onStop}>Stop and edit the message</button>
    </div>
  );
}
