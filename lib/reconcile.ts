/**
 * Compare the sum of confirmed rows with the total written on the page.
 * Pure integer maths on sen. Debts add, payments subtract.
 */

export interface ReconcileRow {
  id: string;
  amountSen: number;
  isPayment: boolean;
  /** Only used to break ties between equally likely rows. */
  amountConfidence?: number;
}

/** One change to one row that would make the page add up. */
export type Fix =
  | { type: "set-amount"; amountSen: number }
  | { type: "flip-type" };

export type LikelyReason =
  | "extra-row"
  | "flipped-type"
  | "digit-misread"
  | "amount-differs"
  | "least-certain";

export interface LikelyRow {
  rowId: string;
  reason: LikelyReason;
  /** Null when no single change to this row would reconcile the page. */
  fix: Fix | null;
}

export type ReconcileResult =
  | { status: "no-total" }
  | { status: "match"; netSen: number; totalSen: number }
  | {
      status: "mismatch";
      netSen: number;
      totalSen: number;
      /** Written total minus the sum of the rows. Never 0. */
      differenceSen: number;
      /** Null only when there are no rows. */
      likely: LikelyRow | null;
    };

/** Debts minus payments. */
export function netSum(rows: readonly ReconcileRow[]): number {
  return rows.reduce((sum, r) => sum + (r.isPayment ? -r.amountSen : r.amountSen), 0);
}

/** The rows after applying one fix to one row. Does not modify the input. */
export function applyFix<R extends ReconcileRow>(rows: readonly R[], rowId: string, fix: Fix): R[] {
  return rows.map((r) => {
    if (r.id !== rowId) return r;
    return fix.type === "set-amount"
      ? { ...r, amountSen: fix.amountSen }
      : { ...r, isPayment: !r.isPayment };
  });
}

/** True when the two numbers have the same digit count and differ in exactly one digit. */
function oneDigitApart(a: number, b: number): boolean {
  const x = String(a);
  const y = String(b);
  if (x.length !== y.length) return false;
  let differing = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) differing++;
  return differing === 1;
}

interface Candidate {
  likely: LikelyRow;
  score: number;
  confidence: number;
  index: number;
}

function candidateFor(row: ReconcileRow, index: number, diff: number): Candidate {
  const confidence = row.amountConfidence ?? 1;
  // Amount this row would need for the page to add up.
  const needed = row.isPayment ? row.amountSen - diff : row.amountSen + diff;
  // Flipping debt <-> payment moves the sum by twice the amount.
  const flipDelta = row.isPayment ? 2 * row.amountSen : -2 * row.amountSen;

  const make = (score: number, reason: LikelyReason, fix: Fix | null): Candidate => ({
    likely: { rowId: row.id, reason, fix },
    score,
    confidence,
    index,
  });

  if (needed === 0 && row.amountSen > 0) return make(0, "extra-row", { type: "set-amount", amountSen: 0 });
  if (flipDelta === diff) return make(1, "flipped-type", { type: "flip-type" });
  if (needed >= 0 && Number.isSafeInteger(needed)) {
    const reason = oneDigitApart(row.amountSen, needed) ? "digit-misread" : "amount-differs";
    return make(reason === "digit-misread" ? 2 : 3, reason, { type: "set-amount", amountSen: needed });
  }
  return make(4, "least-certain", null);
}

export function reconcile(
  rows: readonly ReconcileRow[],
  pageTotalSen: number | null,
): ReconcileResult {
  if (pageTotalSen === null) return { status: "no-total" };
  const netSen = netSum(rows);
  const differenceSen = pageTotalSen - netSen;
  if (differenceSen === 0) return { status: "match", netSen, totalSen: pageTotalSen };

  const candidates = rows.map((r, i) => candidateFor(r, i, differenceSen));
  candidates.sort((a, b) => a.score - b.score || a.confidence - b.confidence || a.index - b.index);
  return {
    status: "mismatch",
    netSen,
    totalSen: pageTotalSen,
    differenceSen,
    likely: candidates[0]?.likely ?? null,
  };
}
