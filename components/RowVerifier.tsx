"use client";

import { cellKey, hauntReasons, reasonLabel, unresolvedCells } from "@/lib/haunt";
import { formatRm } from "@/lib/money";
import type { VerifyState } from "@/lib/verifyState";
import { reconcile } from "@/lib/reconcile";
import { useState } from "react";
import HauntedCell, { CellEditor } from "./HauntedCell";
import ReconcileCard from "./ReconcileCard";

export interface RowVerifierProps {
  state: VerifyState;
  isSample: boolean;
  /** The total written on the page, if any. */
  pageTotalSen: number | null;
  imageUrl: string;
  imageAlt: string;
  saveError: string | null;
  onConfirm: (key: ReturnType<typeof cellKey>) => void;
  onEditName: (id: string, text: string) => string | null;
  onEditAmount: (id: string, text: string) => string | null;
  onDelete: (id: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

const btn =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-4 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300";

export default function RowVerifier({
  state,
  isSample,
  pageTotalSen,
  imageUrl,
  imageAlt,
  saveError,
  onConfirm,
  onEditName,
  onEditAmount,
  onDelete,
  onSave,
  onCancel,
}: RowVerifierProps) {
  const left = unresolvedCells(state.rows, state.resolved, state.quality).length;
  const empty = state.rows.length === 0;
  const blocked = left > 0 || empty;
  const reconciled = reconcile(state.rows, pageTotalSen);
  const likelyId = reconciled.status === "mismatch" ? reconciled.likely?.rowId : undefined;
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; field: "name" | "amount" } | null>(null);

  function startEdit(id: string, field: "name" | "amount") {
    setMenuFor(null);
    setEditing({ id, field });
  }
  /** Close the editor only when the edit was accepted. */
  function finishEdit(error: string | null): string | null {
    if (error === null) setEditing(null);
    return error;
  }

  return (
    <section className="flex flex-col gap-4 pb-36">
      {isSample && (
        <p className="rounded-lg border border-violet-300 bg-violet-950/50 p-3 text-sm">
          Sample page. The names are made up.
        </p>
      )}

      {state.quality?.poor && (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-950/50 p-3 text-sm font-semibold">
          This photo is hard to read: retake it, or check every amount.
        </p>
      )}

      <details className="rounded-lg border border-zinc-700 p-3">
        <summary className="min-h-11 cursor-pointer py-2">Show the page photo</summary>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageUrl} alt={imageAlt} className="mt-2 w-full rounded" />
      </details>

      <p className="text-sm text-zinc-200">
        Check each row. Haunted cells (the glowing ones with a ghost) must be
        confirmed or corrected before you can save. Use the &hellip; menu to edit
        any other cell or remove a row.
      </p>

      <ReconcileCard result={reconciled} rows={state.rows} />

      <ul className="flex flex-col gap-3">
        {state.rows.map((row) => {
          const nameKey = cellKey(row.id, "name");
          const amountKey = cellKey(row.id, "amount");
          const reasons = hauntReasons(row, state.quality);
          const menuOpen = menuFor === row.id;
          const editingHere = editing?.id === row.id ? editing.field : null;
          return (
            <li
              key={row.id}
              className="paper min-h-[90px] py-2 pr-3 pl-8"
              onKeyDown={(e) => {
                if (e.key === "Escape") setMenuFor(null);
              }}
            >
              <div className="flex h-6 items-center gap-2 pr-11 text-xs">
                <span className="muted min-w-0 flex-1 truncate">
                  {row.date ?? "No date"}
                  {row.item ? ` · ${row.item}` : ""}
                </span>
                {row.id === likelyId && (
                  <span className="shrink-0 rounded border border-[#7a3b00] px-1.5 font-bold text-[#7a3b00]">
                    ⚠ Check first
                  </span>
                )}
                <span
                  className={`shrink-0 rounded px-1.5 font-bold ${
                    row.isPayment ? "bg-[#14532d] text-white" : "bg-[#231a10] text-[#efe4c8]"
                  }`}
                >
                  {row.isPayment ? "Paid" : "Owed"}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setMenuFor(menuOpen ? null : row.id)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={`Row menu for ${row.customerName}`}
                className="absolute top-0 right-0 inline-flex h-11 w-11 items-center justify-center rounded-lg text-xl font-bold text-[#231a10]"
              >
                <span aria-hidden="true">⋯</span>
              </button>
              {menuOpen && (
                <>
                  <button
                    type="button"
                    aria-hidden="true"
                    tabIndex={-1}
                    onClick={() => setMenuFor(null)}
                    className="fixed inset-0 z-10 cursor-default"
                  />
                  <div
                    role="menu"
                    className="absolute top-10 right-2 z-20 flex w-44 flex-col overflow-hidden rounded-lg border border-zinc-500 bg-zinc-900 text-zinc-50 shadow-xl"
                  >
                    {(
                      [
                        ["Edit name", () => startEdit(row.id, "name")],
                        ["Edit amount", () => startEdit(row.id, "amount")],
                      ] as const
                    ).map(([text, run]) => (
                      <button
                        key={text}
                        type="button"
                        role="menuitem"
                        onClick={run}
                        className="min-h-11 px-4 text-left text-sm font-medium hover:bg-zinc-800 focus-visible:bg-zinc-800 focus-visible:outline-none"
                      >
                        {text}
                      </button>
                    ))}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuFor(null);
                        if (window.confirm("Remove this row? It will not be saved.")) onDelete(row.id);
                      }}
                      className="min-h-11 border-t border-zinc-700 px-4 text-left text-sm font-medium text-red-200 hover:bg-zinc-800 focus-visible:bg-zinc-800 focus-visible:outline-none"
                    >
                      Remove row
                    </button>
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 items-start gap-2">
                <HauntedCell
                  label="Name"
                  display={row.customerName}
                  haunted={reasons.name.length > 0}
                  reasons={reasons.name.map(reasonLabel)}
                  resolved={state.resolved.has(nameKey)}
                  corrected={state.corrected.has(nameKey)}
                  onConfirm={() => onConfirm(nameKey)}
                  onStartEdit={() => startEdit(row.id, "name")}
                />
                <HauntedCell
                  label="Amount"
                  display={formatRm(row.amountSen)}
                  align="right"
                  haunted={reasons.amount.length > 0}
                  reasons={reasons.amount.map(reasonLabel)}
                  resolved={state.resolved.has(amountKey)}
                  corrected={state.corrected.has(amountKey)}
                  onConfirm={() => onConfirm(amountKey)}
                  onStartEdit={() => startEdit(row.id, "amount")}
                />
              </div>

              {editingHere === "name" && (
                <CellEditor
                  key="name"
                  label="Name"
                  initial={row.customerName}
                  onSubmit={(t) => finishEdit(onEditName(row.id, t))}
                  onCancel={() => setEditing(null)}
                />
              )}
              {editingHere === "amount" && (
                <CellEditor
                  key="amount"
                  label="Amount"
                  initial={formatRm(row.amountSen).replace(/^RM /, "").replace(/,/g, "")}
                  inputMode="decimal"
                  onSubmit={(t) => finishEdit(onEditAmount(row.id, t))}
                  onCancel={() => setEditing(null)}
                />
              )}
            </li>
          );
        })}
      </ul>

      {empty && <p className="text-sm text-zinc-200">No rows left on this page.</p>}

      <div className="fixed inset-x-0 bottom-0 border-t border-zinc-600 bg-[#08070c]/95 backdrop-blur p-4">
        <div className="mx-auto flex max-w-md flex-col gap-2">
          <p aria-live="polite" className="text-sm">
            {empty
              ? "Nothing to save."
              : left > 0
                ? `${left} ${left === 1 ? "cell" : "cells"} left to check`
                : "All checked. Ready to save."}
          </p>
          {saveError && (
            <p role="alert" className="text-sm text-red-300">
              {saveError}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onSave}
              disabled={blocked}
              aria-disabled={blocked}
              className={`${btn} flex-1 border-violet-300 bg-violet-700 text-white disabled:cursor-not-allowed disabled:opacity-50`}
            >
              Save page
            </button>
            <button type="button" onClick={onCancel} className={`${btn} border-zinc-500`}>
              Discard
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
