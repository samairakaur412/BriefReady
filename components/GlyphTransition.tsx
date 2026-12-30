"use client";

import { useEffect, useRef } from "react";
import { GlyphMatrix } from "@/components/ui/glyph-matrix";

export type GlyphPhase = "hidden" | "in" | "hold" | "out";

interface GlyphTransitionProps {
  readonly phase: GlyphPhase;
  readonly slow: boolean;
  readonly onStop: () => void;
}

export function GlyphTransition({ phase, slow, onStop }: GlyphTransitionProps) {
  const stopButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (phase === "in" || phase === "hold") {
      stopButtonRef.current?.focus();
    }
  }, [phase]);

  if (phase === "hidden") return null;

  const statusText = slow
    ? "Still reading. This can take up to a minute."
    : "Reading the message…";

  return (
    <div
      className="glyph-overlay"
      data-phase={phase}
      role="dialog"
      aria-modal="true"
      aria-label="Checking your message"
    >
      <GlyphMatrix
        glyphs="01·•+*/\\<>="
        cellSize={14}
        mutationRate={0.04}
        interval={90}
        fadeBottom={0.6}
        color="#2f3814"
        className="glyph-overlay__canvas"
      />
      <div className="glyph-overlay__panel">
        <p className="glyph-overlay__status" role="status" aria-live="polite">
          {statusText}
        </p>
        <button
          ref={stopButtonRef}
          type="button"
          className="button"
          onClick={onStop}
        >
          Stop and edit the message
        </button>
      </div>
    </div>
  );
}
