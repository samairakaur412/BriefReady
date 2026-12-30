"use client";

import { useEffect, useRef, useState } from "react";

interface Props {
  readonly children: string;
  readonly text: () => string;
  readonly className?: string;
  readonly onCopied?: () => void;
  /** The browser refused. The caller shows the text so it can be copied by hand. */
  readonly onBlocked: (text: string) => void;
}

export function CopyButton({ children, text, className = "button", onCopied, onBlocked }: Props) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const value = text();
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      onBlocked(value);
      return;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
    onCopied?.();
  }

  return (
    <button type="button" className={`${className} copy`} onClick={copy}>
      <span className="copy__label" data-hidden={copied || undefined}>{children}</span>
      <span className="copy__done" role="status">{copied ? "Copied" : ""}</span>
    </button>
  );
}
