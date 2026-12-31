"use client";

import { useEffect, useRef } from "react";
import { LightRays } from "@/components/ui/light-rays";
import type { GlyphPhase } from "./GlyphTransition";

interface LightTransitionProps {
  readonly phase: GlyphPhase;
  readonly slow: boolean;
  readonly onStop: () => void;
}

export function LightTransition({ phase, slow, onStop }: LightTransitionProps) {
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
      className="rays-overlay"
      data-phase={phase}
      role="dialog"
      aria-modal="true"
      aria-label="Checking your message"
    >
      <LightRays
        count={9}
        color="rgba(92, 107, 42, 0.4)"
        blur={30}
        speed={3}
        length="100vh"
      />
      <div className="rays-overlay__panel">
        <p className="rays-overlay__status" role="status" aria-live="polite">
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
