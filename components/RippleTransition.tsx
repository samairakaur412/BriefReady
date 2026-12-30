"use client";

import { useEffect, useRef } from "react";
import { Ripple } from "@/components/ui/ripple";
import type { GlyphPhase } from "./GlyphTransition";

interface RippleTransitionProps {
  readonly phase: GlyphPhase;
  readonly slow: boolean;
  readonly onStop: () => void;
}

export function RippleTransition({
  phase,
  slow,
  onStop,
}: RippleTransitionProps) {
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
      className="ripple-overlay"
      data-phase={phase}
      role="dialog"
      aria-modal="true"
      aria-label="Checking your message"
    >
      <Ripple mainCircleSize={210} mainCircleOpacity={0.3} numCircles={10} />
      <div className="ripple-overlay__panel">
        <p className="ripple-overlay__status" role="status" aria-live="polite">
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
