import { formatRm, formatSignedRm } from "@/lib/money";
import type { LikelyRow, ReconcileResult } from "@/lib/reconcile";

export interface ReconcileCardRow {
  id: string;
  customerName: string;
  amountSen: number;
  isPayment: boolean;
}

function describeLikely(likely: LikelyRow, row: ReconcileCardRow | undefined, position: number): string {
  const who = row ? `Row ${position}, ${row.customerName} (${formatRm(row.amountSen)})` : "A row";
  const fix = likely.fix;
  switch (likely.reason) {
    case "extra-row":
      return `Check first: ${who}. Its amount is exactly the difference. If it should not be on this page, the page adds up.`;
    case "flipped-type":
      return `Check first: ${who}. If it is really ${row?.isPayment ? "owed, not paid" : "paid, not owed"}, the page adds up.`;
    case "digit-misread":
      return fix?.type === "set-amount"
        ? `Check first: ${who}. If the amount is ${formatRm(fix.amountSen)} (one digit different), the page adds up.`
        : `Check first: ${who}.`;
    case "amount-differs":
      return fix?.type === "set-amount"
        ? `Check first: ${who}, the one the reader was least sure of. If its amount is ${formatRm(fix.amountSen)}, the page adds up.`
        : `Check first: ${who}.`;
    case "least-certain":
      return `No single change to one row fixes it. ${who} is the one the reader was least sure of.`;
  }
}

/** Reconcile result for the verify screen. Icon and words, not colour alone. */
export default function ReconcileCard({
  result,
  rows,
}: {
  result: ReconcileResult;
  rows: readonly ReconcileCardRow[];
}) {
  const box = "rounded-lg border p-3 text-sm";

  if (result.status === "no-total") {
    return (
      <section aria-label="Page total check" className={`${box} border-zinc-600`}>
        <p>
          <span aria-hidden="true">ℹ </span>
          <strong>No total written.</strong> This page has no total to compare with.
        </p>
      </section>
    );
  }

  if (result.status === "match") {
    return (
      <section aria-label="Page total check" className={`${box} border-emerald-300 bg-emerald-950/40`}>
        <p>
          <span aria-hidden="true">✓ </span>
          <strong>Adds up.</strong> The rows come to {formatSignedRm(result.netSen)}, the same as the total
          written on the page.
        </p>
      </section>
    );
  }

  const index = result.likely ? rows.findIndex((r) => r.id === result.likely!.rowId) : -1;
  const row = index >= 0 ? rows[index] : undefined;
  return (
    <section aria-label="Page total check" className={`${box} flex flex-col gap-2 border-amber-300 bg-amber-950/40`}>
      <p>
        <span aria-hidden="true">⚠ </span>
        <strong>Does not add up.</strong> The page says {formatRm(result.totalSen)}. The rows come to{" "}
        {formatSignedRm(result.netSen)}. The page is {formatRm(Math.abs(result.differenceSen))}{" "}
        {result.differenceSen > 0 ? "more" : "less"} than the rows.
      </p>
      {result.likely && <p>{describeLikely(result.likely, row, index + 1)}</p>}
      <p className="text-zinc-300">
        A row may also be missing, or the written total may be wrong. You can still save.
      </p>
    </section>
  );
}
