"use client";

import { useId, useState } from "react";
import { GhostIcon } from "./Ghost";

const btn =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-3 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1";

export interface HauntedCellProps {
  label: string;
  /** What the cell shows. */
  display: string;
  haunted: boolean;
  /** Why the cell is haunted, shown as short labels. */
  reasons?: string[];
  resolved: boolean;
  corrected: boolean;
  align?: "left" | "right";
  onConfirm: () => void;
  onStartEdit: () => void;
}

/**
 * One compact cell. Confirm and Edit appear only while the cell is haunted;
 * other edits live in the row menu.
 */
export default function HauntedCell({
  label,
  display,
  haunted,
  reasons = [],
  resolved,
  corrected,
  align = "left",
  onConfirm,
  onStartEdit,
}: HauntedCellProps) {
  const unresolved = haunted && !resolved;
  const lower = label.toLowerCase();

  if (unresolved) {
    return (
      <div className="haunted flex min-w-0 flex-col gap-1 p-1.5" data-haunted="true">
        <p className="flex items-center gap-1.5 text-lg font-semibold leading-7">
          <span className="shrink-0 text-[#7dffb4]">
            <GhostIcon size={18} color="#7dffb4" />
          </span>
          <span className="sr-only">Haunted {lower}: </span>
          <span className="min-w-0 break-words">{display}</span>
        </p>
        {reasons.length > 0 && (
          <p className="text-xs font-semibold text-[#e2ffee]">Why: {reasons.join(", ")}</p>
        )}
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={onConfirm}
            className={`${btn} border-[#7dffb4] bg-[#7dffb4] text-[#06180f] focus-visible:ring-[#7dffb4]`}
            aria-label={`Confirm ${lower}: ${display}`}
          >
            Confirm
          </button>
          <button
            type="button"
            onClick={onStartEdit}
            className={`${btn} border-[#7dffb4] text-[#e2ffee] focus-visible:ring-[#7dffb4]`}
            aria-label={`Edit ${lower}: ${display}`}
          >
            Edit
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex min-w-0 flex-col justify-center p-1.5 ${resolved ? "settle rounded-lg" : ""}`}>
      <p className={`text-lg font-semibold leading-7 break-words ${align === "right" ? "tabular-nums" : ""}`}>
        <span className="sr-only">{label}: </span>
        {display}
      </p>
      {haunted && resolved && (
        <p className="text-xs font-semibold text-[#14532d]">
          <span aria-hidden="true">✓ </span>
          {corrected ? "Corrected" : "Confirmed"}
        </p>
      )}
    </div>
  );
}

/** Inline editor shown under the row while one cell is being edited. */
export function CellEditor({
  label,
  initial,
  inputMode = "text",
  onSubmit,
  onCancel,
}: {
  label: string;
  initial: string;
  inputMode?: "text" | "decimal";
  /** Returns an error message when the edit is rejected, else null. */
  onSubmit: (text: string) => string | null;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(onSubmit(text));
  }

  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-2 border-t border-[#5a4a35]/40 pt-2">
      <label htmlFor={inputId} className="text-sm font-semibold">
        New {label.toLowerCase()}
      </label>
      <input
        id={inputId}
        value={text}
        onChange={(e) => setText(e.target.value)}
        inputMode={inputMode}
        autoFocus
        className="min-h-11 rounded-lg border-2 border-[#5a4a35] bg-[#fffaf0] px-3 text-base text-[#231a10]"
      />
      {error && (
        <p role="alert" className="text-sm font-semibold text-[#8a1c1c]">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={`${btn} border-[#4c1d95] bg-[#4c1d95] text-white focus-visible:ring-[#4c1d95]`}>
          Save change
        </button>
        <button
          type="button"
          onClick={onCancel}
          className={`${btn} border-[#5a4a35] text-[#231a10] focus-visible:ring-[#4c1d95]`}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
