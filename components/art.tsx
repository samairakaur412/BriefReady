import type { Status } from "@/lib/schema";

/** The highlighter. Decorative, so screen readers skip it. */
export function Pen() {
  return (
    <div className="pen" data-pen aria-hidden="true">
      <svg viewBox="0 0 230 60" width="230" height="60">
        <path d="M42 18 16 24 4 42l38-2z" className="pen__tip" />
        <path d="M70 7 42 15v28l28 9z" className="pen__neck" />
        <rect x="68" y="4" width="158" height="51" rx="11" className="pen__barrel" />
        <rect x="82" y="4" width="17" height="51" className="pen__band" />
        <rect x="112" y="13" width="98" height="6" rx="3" className="pen__shine" />
        <rect x="216" y="13" width="14" height="33" rx="5" className="pen__band" />
      </svg>
    </div>
  );
}

/** An ink stamp for Confirmed, a pencilled question mark for Unclear, nothing otherwise. */
export function LabelMark({ status }: { status: Status }) {
  if (status === "confirmed") {
    return (
      <svg className="label-mark label-mark--confirmed" data-mark="confirmed" viewBox="0 0 60 60" aria-hidden="true">
        <circle cx="30" cy="30" r="27" />
        <circle cx="30" cy="30" r="22" strokeWidth="1.5" />
        <path d="M19 31l8 8 15-18" strokeWidth="5" />
      </svg>
    );
  }
  if (status === "unclear") {
    return (
      <svg className="label-mark label-mark--unclear" data-mark="unclear" viewBox="0 0 60 60" aria-hidden="true">
        <path pathLength="1" strokeWidth="4" d="M18 21C17 8 42 6 43 20c1 10-13 11-13 21" />
        <path pathLength="1" strokeWidth="5" d="M29 50l2 1" />
      </svg>
    );
  }
  return null;
}
