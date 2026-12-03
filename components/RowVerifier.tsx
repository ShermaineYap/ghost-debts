"use client";

import { cellKey, unresolvedCells } from "@/lib/haunt";
import { formatRm } from "@/lib/money";
import type { VerifyState } from "@/lib/verifyState";
import { isHaunted } from "@/lib/haunt";
import { reconcile } from "@/lib/reconcile";
import HauntedCell from "./HauntedCell";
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
  const left = unresolvedCells(state.rows, state.resolved).length;
  const empty = state.rows.length === 0;
  const blocked = left > 0 || empty;
  const reconciled = reconcile(state.rows, pageTotalSen);
  const likelyId = reconciled.status === "mismatch" ? reconciled.likely?.rowId : undefined;

  return (
    <section className="flex flex-col gap-4 pb-40">
      {isSample && (
        <p className="rounded-lg border border-violet-300 bg-violet-950/50 p-3 text-sm">
          Sample page. The names are made up.
        </p>
      )}

      <details className="rounded-lg border border-zinc-700 p-3">
        <summary className="min-h-11 cursor-pointer py-2">Show the page photo</summary>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageUrl} alt={imageAlt} className="mt-2 w-full rounded" />
      </details>

      <p className="text-sm text-zinc-200">
        Check each row. Cells marked Haunted must be confirmed or corrected
        before you can save.
      </p>

      <ReconcileCard result={reconciled} rows={state.rows} />

      <ul className="flex flex-col gap-4">
        {state.rows.map((row, index) => {
          const nameKey = cellKey(row.id, "name");
          const amountKey = cellKey(row.id, "amount");
          return (
            <li key={row.id} className="flex flex-col gap-3 rounded-xl border border-zinc-600 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-200">
                <span>
                  Row {index + 1} · {row.date ?? "No date"}
                  {row.item ? ` · ${row.item}` : ""}
                </span>
                {row.id === likelyId && (
                  <span className="rounded border border-amber-300 px-2 py-1 text-xs font-bold text-amber-200">
                    ⚠ Check this row first
                  </span>
                )}
                <span
                  className={`rounded px-2 py-1 text-xs font-bold ${
                    row.isPayment ? "bg-emerald-300 text-black" : "bg-zinc-200 text-black"
                  }`}
                >
                  {row.isPayment ? "Paid" : "Owed"}
                </span>
              </div>
              <HauntedCell
                label="Name"
                display={row.customerName}
                editValue={row.customerName}
                haunted={isHaunted(row.nameConfidence)}
                resolved={state.resolved.has(nameKey)}
                corrected={state.corrected.has(nameKey)}
                onConfirm={() => onConfirm(nameKey)}
                onEdit={(t) => onEditName(row.id, t)}
              />
              <HauntedCell
                label="Amount"
                display={formatRm(row.amountSen)}
                editValue={formatRm(row.amountSen).replace(/^RM /, "").replace(/,/g, "")}
                inputMode="decimal"
                haunted={isHaunted(row.amountConfidence)}
                resolved={state.resolved.has(amountKey)}
                corrected={state.corrected.has(amountKey)}
                onConfirm={() => onConfirm(amountKey)}
                onEdit={(t) => onEditAmount(row.id, t)}
              />
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Remove this row? It will not be saved.")) onDelete(row.id);
                }}
                className={`${btn} self-start border-zinc-500 text-zinc-200`}
              >
                Remove row
              </button>
            </li>
          );
        })}
      </ul>

      {empty && <p className="text-sm text-zinc-200">No rows left on this page.</p>}

      <div className="fixed inset-x-0 bottom-0 border-t border-zinc-600 bg-[#0e0b14] p-4">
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
              className={`${btn} flex-1 border-violet-300 bg-violet-500 text-white disabled:cursor-not-allowed disabled:opacity-50`}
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
