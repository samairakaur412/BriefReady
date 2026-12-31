"use client";

import { Fragment, useRef, useState, type ReactNode } from "react";
import type { Detail, Row } from "@/lib/edits";
import { formatDisplayDate } from "@/lib/dates";
import { WordingForm } from "./WordingForm";

export type DeadlineInfo = {
  sentOn: string;
  resolvedISO: string | null;
  /** Such as "By 7 January 2027". */
  due: string | null;
  workedFrom: string | null;
  rulesOnly: boolean;
  isUserPicked: boolean;
  hasConflict: boolean;
  onSentOnChange: (iso: string) => void;
  onPickDate: (iso: string) => void;
};

type Props = {
  rows: Row[];
  details: Detail[];
  /** Things with a date of their own, such as a logo that is needed first. */
  parts: Detail[];
  done: readonly string[];
  deadlineInfo?: DeadlineInfo;
  onToggle: (id: string) => void;
  onAdd: (text: string) => void;
  onRename: (id: string, text: string) => void;
  /** Returns how to undo it. */
  onDelete: (row: Row) => () => void;
  /** Goes at the bottom of the sheet. */
  children?: ReactNode;
};

const ADDING = "new";

export function Checklist({ rows, details, parts, done, deadlineInfo, onToggle, onAdd, onRename, onDelete, children }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [removed, setRemoved] = useState<{ text: string; undo: () => void } | null>(null);
  const [pickDraft, setPickDraft] = useState<string | null>(null);
  const count = useRef<HTMLParagraphElement>(null);
  const ticked = rows.filter(({ id }) => done.includes(id)).length;

  function close(id: string) {
    setOpen(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-edit="${CSS.escape(id)}"]`)?.focus());
  }

  // Things with their own date go right under the deadline of the whole project
  const partRows = parts.map(({ title, value, from }) => (
    <div key={title} className="details__deadline">
      <dt>{title}</dt>
      <dd>
        <span className={value === null ? "tbc" : "details__date"}>{value ?? "TBC"}</span>
        {value !== null && from && <p className="note details__note">The client wrote &ldquo;{from}&rdquo;</p>}
      </dd>
    </div>
  ));

  return (
    <section className="list" aria-labelledby="checklist-title">
      <h2 id="checklist-title">Checklist</h2>
      <p className="count" ref={count} tabIndex={-1} role="status">{ticked} of {rows.length} done</p>
      {rows.length === 0 && <p className="note">No confirmed deliverables yet. Confirm one in the brief, or add your own here.</p>}
      <ul className="checks">
        {rows.map((row) => (
          <li key={row.id}>
            {open === row.id ? (
              <WordingForm start={row.text} label="Deliverable" action="Save" onSave={(text) => { onRename(row.id, text); close(row.id); }} onCancel={() => close(row.id)} />
            ) : (
              <div className="line">
                <label className="check">
                  <input type="checkbox" checked={done.includes(row.id)} onChange={() => onToggle(row.id)} />
                  <span className="line__text">
                    <span className="check__text">{row.text}</span>
                    {row.yours && <span className="note line__by">Added by you</span>}
                  </span>
                </label>
                <button type="button" className="link" data-edit={row.id} onClick={() => setOpen(row.id)}>Edit<span className="sr-only"> {row.text}</span></button>
                <button type="button" className="link" onClick={() => { setRemoved({ text: row.text, undo: onDelete(row) }); count.current?.focus(); }}>
                  Delete<span className="sr-only"> {row.text}</span>
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {removed && (
        <p className="note" role="status">
          Deleted “{removed.text}”.{" "}
          <button type="button" className="link" onClick={() => { removed.undo(); setRemoved(null); count.current?.focus(); }}>Undo</button>
        </p>
      )}
      {open === ADDING ? (
        <WordingForm start="" label="New deliverable" action="Add" onSave={(text) => { onAdd(text); close(ADDING); }} onCancel={() => close(ADDING)} />
      ) : (
        <button type="button" className="link" data-edit={ADDING} onClick={() => setOpen(ADDING)}>Add a deliverable</button>
      )}
      <dl className="details">
        {details.map(({ title, value }) => {
          if (title === "Deadline" && deadlineInfo) {
            const displayValue =
              !deadlineInfo.hasConflict && deadlineInfo.resolvedISO
                ? `By ${formatDisplayDate(deadlineInfo.resolvedISO)}`
                : value && ((!deadlineInfo.hasConflict && deadlineInfo.due) || value);
            const showSentOn =
              !deadlineInfo.hasConflict &&
              (deadlineInfo.rulesOnly
                ? !deadlineInfo.isUserPicked
                : displayValue === null || deadlineInfo.resolvedISO !== null);
            const showPick = !deadlineInfo.hasConflict && deadlineInfo.rulesOnly;
            const pickValue = pickDraft ?? (deadlineInfo.resolvedISO ?? "");

            return (
              <Fragment key={title}>
              <div className="details__deadline">
                <dt>{title}</dt>
                <dd>
                  <span className={displayValue === null ? "tbc" : "details__date"}>
                    {displayValue ?? "TBC"}
                  </span>
                  {!deadlineInfo.hasConflict &&
                    deadlineInfo.resolvedISO &&
                    deadlineInfo.workedFrom && (
                      <p className="note details__note">
                        Worked out from &ldquo;{deadlineInfo.workedFrom}&rdquo;, counted from{" "}
                        {formatDisplayDate(deadlineInfo.sentOn)}
                      </p>
                    )}
                  {(showSentOn || showPick) && (
                    <div className="details__inputs">
                      {showSentOn && (
                        <label className="note details__field">
                          Message sent on
                          <input
                            type="date"
                            key={deadlineInfo.sentOn}
                            defaultValue={deadlineInfo.sentOn}
                            onBlur={(e) => {
                              const val = e.target.value;
                              const year = Number(val.slice(0, 4));
                              if (
                                /^\d{4}-\d{2}-\d{2}$/.test(val) &&
                                year >= 2020 &&
                                val !== deadlineInfo.sentOn
                              ) {
                                deadlineInfo.onSentOnChange(val);
                              }
                            }}
                          />
                        </label>
                      )}
                      {showPick && (
                        <label className="note details__field">
                          Pick a date
                          <span className="details__pick">
                            <input
                              type="date"
                              value={pickValue}
                              onChange={(e) => setPickDraft(e.target.value)}
                            />
                            <button
                              type="button"
                              className="button"
                              onClick={() => {
                                const year = Number(pickValue.slice(0, 4));
                                if (/^\d{4}-\d{2}-\d{2}$/.test(pickValue) && year >= 2020) {
                                  deadlineInfo.onPickDate(pickValue);
                                }
                              }}
                            >
                              Save
                            </button>
                          </span>
                        </label>
                      )}
                    </div>
                  )}
                </dd>
              </div>
              {partRows}
              </Fragment>
            );
          }
          return (
            <div key={title}><dt>{title}</dt><dd className={value === null ? "tbc" : undefined}>{value ?? "TBC"}</dd></div>
          );
        })}
      </dl>
      {children}
    </section>
  );
}
