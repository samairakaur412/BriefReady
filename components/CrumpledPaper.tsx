"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { prefersCalm } from "./desk-motion";
import { createPaper, type Paper } from "./paper-gl";

const OPEN_MS = 1900;
/** Room around the sheet for its uneven edge. Must match .crumple canvas in globals.css. */
const MARGIN = 28;

/** A ball of paper that opens into a sheet the first time the reader scrolls to it, and then stays open. */
export function CrumpledPaper({ children, labelledBy }: { children: ReactNode; labelledBy: string }) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const [sheet, board, words] = [root.current, canvas.current, content.current];
    if (!sheet || !board || !words) return;
    const paper: Paper | null = createPaper(board, MARGIN);
    // No WebGL in this browser: an ordinary sheet of paper instead.
    if (!paper) sheet.dataset.plain = "";
    let open = 0;
    let frame = 0;
    let started = false;

    const draw = (amount: number) => {
      open = amount;
      paper?.draw(amount);
      const shown = Math.min(1, Math.max(0, (amount - 0.68) / 0.32));
      words.style.opacity = String(shown);
      words.style.transform = shown < 1 ? `scale(${0.95 + shown * 0.05})` : "";
      if (amount >= 1) sheet.dataset.open = "";
    };
    const stopWatching = () => {
      window.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
    };
    const start = (slowly: boolean) => {
      if (started && slowly) return;
      started = true;
      stopWatching();
      cancelAnimationFrame(frame);
      if (!slowly || !paper || prefersCalm()) return draw(1);
      const from = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - from) / OPEN_MS));
        draw(t);
        if (t < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    function look() {
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atEnd || sheet!.getBoundingClientRect().top < window.innerHeight * 0.62) start(true);
    }
    // Someone using the keyboard arrived here before the paper opened.
    const openNow = () => start(false);
    const lost = (event: Event) => {
      event.preventDefault();
      sheet.dataset.plain = "";
      start(false);
    };

    const onSize = new ResizeObserver(() => {
      paper?.resize(sheet.offsetWidth, sheet.offsetHeight);
      paper?.draw(open);
    });
    onSize.observe(sheet);
    draw(0);
    words.addEventListener("focusin", openNow);
    board.addEventListener("webglcontextlost", lost);
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look);
    frame = requestAnimationFrame(look);
    return () => {
      stopWatching();
      cancelAnimationFrame(frame);
      onSize.disconnect();
      words.removeEventListener("focusin", openNow);
      board.removeEventListener("webglcontextlost", lost);
      paper?.destroy();
      delete sheet.dataset.open;
      delete sheet.dataset.plain;
    };
  }, []);

  return (
    <section ref={root} className="crumple" aria-labelledby={labelledBy}>
      <canvas ref={canvas} aria-hidden="true" />
      <div ref={content} className="crumple__content">{children}</div>
    </section>
  );
}
