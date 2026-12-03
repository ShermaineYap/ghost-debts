"use client";

import { useId, useState } from "react";

const btn =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-4 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300";

export interface HauntedCellProps {
  label: string;
  /** What the cell shows. */
  display: string;
  /** What the edit box starts with. */
  editValue: string;
  haunted: boolean;
  resolved: boolean;
  corrected: boolean;
  inputMode?: "text" | "decimal";
  onConfirm: () => void;
  /** Returns an error message when the edit is rejected, else null. */
  onEdit: (text: string) => string | null;
}

export default function HauntedCell({
  label,
  display,
  editValue,
  haunted,
  resolved,
  corrected,
  inputMode = "text",
  onConfirm,
  onEdit,
}: HauntedCellProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(editValue);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const unresolved = haunted && !resolved;
  const frame = unresolved
    ? "border-2 border-amber-300 bg-amber-950/40"
    : "border border-zinc-700";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const message = onEdit(text);
    setError(message);
    if (message === null) setEditing(false);
  }

  return (
    <div className={`rounded-lg p-3 ${frame}`} data-haunted={unresolved || undefined}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wide text-zinc-300">{label}</p>
          <p className="text-lg font-medium break-words">{display}</p>
        </div>
        {unresolved && (
          <span className="shrink-0 rounded bg-amber-300 px-2 py-1 text-xs font-bold text-black">
            <span aria-hidden="true">👻 </span>Haunted
          </span>
        )}
        {haunted && resolved && (
          <span className="shrink-0 rounded border border-emerald-300 px-2 py-1 text-xs font-bold text-emerald-200">
            <span aria-hidden="true">✓ </span>
            {corrected ? "Corrected" : "Confirmed"}
          </span>
        )}
      </div>

      {editing ? (
        <form onSubmit={submit} className="mt-3 flex flex-col gap-2">
          <label htmlFor={inputId} className="text-sm">
            New {label.toLowerCase()}
          </label>
          <input
            id={inputId}
            value={text}
            onChange={(e) => setText(e.target.value)}
            inputMode={inputMode}
            autoFocus
            className="min-h-11 rounded-lg border border-zinc-500 bg-black px-3 text-base text-white"
          />
          {error && (
            <p role="alert" className="text-sm text-red-300">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" className={`${btn} border-violet-300 bg-violet-500 text-white`}>
              Save change
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setError(null);
              }}
              className={`${btn} border-zinc-500`}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex gap-2">
          {unresolved && (
            <button
              type="button"
              onClick={onConfirm}
              className={`${btn} border-emerald-300 text-emerald-100`}
              aria-label={`Confirm ${label.toLowerCase()}: ${display}`}
            >
              Confirm
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setText(editValue);
              setError(null);
              setEditing(true);
            }}
            className={`${btn} border-zinc-500`}
            aria-label={`Edit ${label.toLowerCase()}: ${display}`}
          >
            Edit
          </button>
        </div>
      )}
    </div>
  );
}
