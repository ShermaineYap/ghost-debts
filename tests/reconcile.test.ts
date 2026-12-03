import fc from "fast-check";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyFix, netSum, reconcile, type ReconcileRow } from "@/lib/reconcile";
import { readingSchema } from "@/lib/schema";

const rowsArb = fc
  .array(
    fc.record({
      amountSen: fc.integer({ min: 0, max: 1_000_000_000 }),
      isPayment: fc.boolean(),
      amountConfidence: fc.option(fc.double({ min: 0, max: 1, noNaN: true }), { nil: undefined }),
    }),
    { maxLength: 15 },
  )
  .map((rows) => rows.map((r, i): ReconcileRow => ({ ...r, id: `r${i}` })));

const independentNet = (rows: readonly ReconcileRow[]) => {
  let debts = 0;
  let paid = 0;
  for (const r of rows) {
    if (r.isPayment) paid += r.amountSen;
    else debts += r.amountSen;
  }
  return debts - paid;
};

describe("reconcile", () => {
  it("has no result without a written total", () => {
    fc.assert(
      fc.property(rowsArb, (rows) => {
        expect(reconcile(rows, null)).toEqual({ status: "no-total" });
      }),
    );
  });

  it("reports a mismatch exactly when the net sum differs from the written total", () => {
    fc.assert(
      fc.property(rowsArb, fc.integer({ min: 0, max: 15_000_000_000 }), (rows, total) => {
        const result = reconcile(rows, total);
        const net = independentNet(rows);
        expect(result.status === "mismatch").toBe(net !== total);
        expect(result.status === "match").toBe(net === total);
        if (result.status === "mismatch") {
          expect(result.netSen).toBe(net);
          expect(result.totalSen).toBe(total);
          expect(result.differenceSen).toBe(total - net);
          expect(result.differenceSen).not.toBe(0);
        }
      }),
      { numRuns: 500 },
    );
  });

  it("matches when the written total is the net sum", () => {
    fc.assert(
      fc.property(rowsArb, (rows) => {
        const net = independentNet(rows);
        fc.pre(net >= 0);
        expect(reconcile(rows, net)).toEqual({ status: "match", netSen: net, totalSen: net });
      }),
    );
  });

  it("points at one of the rows, and its fix makes the page add up", () => {
    fc.assert(
      fc.property(rowsArb, fc.integer({ min: 0, max: 15_000_000_000 }), (rows, total) => {
        const result = reconcile(rows, total);
        if (result.status !== "mismatch") return;
        if (rows.length === 0) {
          expect(result.likely).toBeNull();
          return;
        }
        const likely = result.likely!;
        expect(rows.map((r) => r.id)).toContain(likely.rowId);
        if (likely.fix) {
          const fixed = applyFix(rows, likely.rowId, likely.fix);
          expect(reconcile(fixed, total).status).toBe("match");
        } else {
          expect(likely.reason).toBe("least-certain");
        }
      }),
      { numRuns: 500 },
    );
  });

  it("finds a working fix when one row of a consistent page was altered", () => {
    fc.assert(
      fc.property(
        rowsArb.filter((rows) => rows.length > 0),
        fc.nat(),
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.boolean(),
        (rows, pick, delta, up) => {
          const total = independentNet(rows);
          fc.pre(total >= 0);
          const i = pick % rows.length;
          const altered = up ? rows[i].amountSen + delta : rows[i].amountSen - delta;
          fc.pre(altered >= 0);
          const misread = rows.map((r, j) => (j === i ? { ...r, amountSen: altered } : r));
          const result = reconcile(misread, total);
          expect(result.status).toBe("mismatch");
          if (result.status !== "mismatch") return;
          expect(result.likely?.fix).toBeTruthy();
          const fixed = applyFix(misread, result.likely!.rowId, result.likely!.fix!);
          expect(reconcile(fixed, total).status).toBe("match");
        },
      ),
      { numRuns: 500 },
    );
  });

  it("does not modify its input and is deterministic", () => {
    fc.assert(
      fc.property(rowsArb, fc.integer({ min: 0, max: 1_000_000 }), (rows, total) => {
        const snapshot = JSON.stringify(rows);
        const a = reconcile(rows, total);
        const b = reconcile(rows, total);
        expect(JSON.stringify(rows)).toBe(snapshot);
        expect(a).toEqual(b);
      }),
    );
  });

  it("prefers the extra, flipped, one-digit and low-confidence rows in that order", () => {
    const row = (id: string, amountSen: number, isPayment = false, amountConfidence = 0.9): ReconcileRow => ({
      id, amountSen, isPayment, amountConfidence,
    });
    // Total is 450 lower than the rows: the 450 row is probably extra.
    const extra = reconcile([row("a", 1000), row("b", 450), row("c", 300)], 1300);
    expect(extra).toMatchObject({ status: "mismatch", differenceSen: -450, likely: { rowId: "b", reason: "extra-row" } });
    // A payment of 500 read as a debt: the rows give 700 + 500 = 1200 but the page says 700 - 500 = 200.
    const flipped = reconcile([row("a", 700), row("b", 500)], 200);
    expect(flipped).toMatchObject({ likely: { rowId: "b", reason: "flipped-type", fix: { type: "flip-type" } } });
    // 890 should be 790: one digit apart beats the lower-confidence row.
    const digit = reconcile([row("a", 890, false, 0.9), row("b", 120, false, 0.2)], 910);
    expect(digit).toMatchObject({ differenceSen: -100, likely: { rowId: "a", reason: "digit-misread", fix: { type: "set-amount", amountSen: 790 } } });
    // Otherwise the least confident row goes first.
    const lowest = reconcile([row("a", 1000, false, 0.95), row("b", 2000, false, 0.5)], 3777);
    expect(lowest).toMatchObject({ likely: { rowId: "b", reason: "amount-differs" } });
    expect(reconcile([], 500)).toMatchObject({ status: "mismatch", likely: null });
  });

  it("falls back to the least confident row, without a fix, when no one change can reconcile", () => {
    // Two debts of 30 and 40, written total 0: no amount can go below zero and no flip gives -70.
    const rows: ReconcileRow[] = [
      { id: "a", amountSen: 30, isPayment: false, amountConfidence: 0.9 },
      { id: "b", amountSen: 40, isPayment: false, amountConfidence: 0.6 },
    ];
    expect(reconcile(rows, 0)).toMatchObject({
      status: "mismatch",
      differenceSen: -70,
      likely: { rowId: "b", reason: "least-certain", fix: null },
    });
  });
});

describe("sample page", () => {
  it("shows a mismatch that points at the reading the demo wants checked", () => {
    const reading = readingSchema.parse(
      JSON.parse(readFileSync(new URL("../public/samples/sample-page-1.json", import.meta.url), "utf8")),
    );
    const rows = reading.rows.map((r, i) => ({ ...r, id: `s${i}` }));
    expect(netSum(rows)).toBe(6465);
    const result = reconcile(rows, reading.pageTotalSen);
    // Auntie Mei's "8.90" is the doubtful amount (confidence 0.62); the page says 7.90.
    expect(result).toMatchObject({
      status: "mismatch",
      totalSen: 6365,
      netSen: 6465,
      differenceSen: -100,
      likely: { rowId: "s2", reason: "digit-misread", fix: { type: "set-amount", amountSen: 790 } },
    });
    expect(reading.rows[2].customerName).toBe("Auntie Mei");
  });
});
