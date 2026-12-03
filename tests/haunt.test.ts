import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  canSave,
  cellKey,
  hauntedCells,
  isHaunted,
  type CellKey,
} from "@/lib/haunt";
import { verifyRowsArb } from "./helpers";

describe("isHaunted", () => {
  it("is true if and only if confidence < 0.8", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (c) => {
        expect(isHaunted(c)).toBe(c < 0.8);
      }),
    );
  });

  it("treats exactly 0.8 as not haunted", () => {
    expect(isHaunted(0.8)).toBe(false);
    expect(isHaunted(0.7999999)).toBe(true);
  });
});

describe("canSave", () => {
  const allKeys = (rows: { id: string }[]): CellKey[] =>
    rows.flatMap((r) => [cellKey(r.id, "name"), cellKey(r.id, "amount")]);

  it("is true iff every haunted cell is in the resolved set", () => {
    fc.assert(
      fc.property(
        verifyRowsArb,
        fc.infiniteStream(fc.boolean()),
        (rows, coin) => {
          const it = coin[Symbol.iterator]();
          const resolved = new Set(
            allKeys(rows).filter(() => it.next().value as boolean),
          );
          const expected = hauntedCells(rows).every((k) => resolved.has(k));
          expect(canSave(rows, resolved)).toBe(expected);
          // independent oracle
          const oracle = rows.every(
            (r) =>
              (r.nameConfidence >= 0.8 || resolved.has(cellKey(r.id, "name"))) &&
              (r.amountConfidence >= 0.8 || resolved.has(cellKey(r.id, "amount"))),
          );
          expect(canSave(rows, resolved)).toBe(oracle);
        },
      ),
    );
  });

  it("is blocked by one unresolved haunted cell and freed by resolving it", () => {
    fc.assert(
      fc.property(verifyRowsArb.filter((r) => r.length > 0), (rows) => {
        const haunted = hauntedCells(rows);
        fc.pre(haunted.length > 0);
        const all = new Set(haunted);
        expect(canSave(rows, all)).toBe(true);
        const missingOne = new Set(haunted.slice(1));
        expect(canSave(rows, missingOne)).toBe(false);
      }),
    );
  });

  it("is true when there are no rows", () => {
    expect(canSave([], new Set())).toBe(true);
  });

  it("ignores resolved cells of rows that were deleted", () => {
    const rows = [
      { id: "a", date: null, customerName: "X", item: null, amountSen: 100, isPayment: false, nameConfidence: 0.5, amountConfidence: 1 },
    ];
    expect(canSave(rows, new Set())).toBe(false);
    expect(canSave([], new Set([cellKey("a", "name")]))).toBe(true);
  });
});

// ---- silent-misreads: combined rule -------------------------------------

import { hauntReasons, reasonLabel } from "@/lib/haunt";
import { parseRm } from "@/lib/money";
import type { PageQuality } from "@/lib/quality";

const poor: PageQuality = {
  sharpness: 5, contrast: 90, longSide: 800, poor: true, reasons: ["low_contrast", "low_resolution"],
};
const good: PageQuality = { sharpness: 200, contrast: 190, longSide: 1450, poor: false, reasons: [] };

const base = {
  amountSen: 1250,
  nameConfidence: 0.95,
  amountConfidence: 0.95,
  rawAmount: "12.50",
  rawName: "Kak Lina",
};

const poorArb: fc.Arbitrary<PageQuality> = fc
  .subarray(["blurry", "low_contrast", "low_resolution"] as const)
  .map((reasons) => ({ sharpness: 1, contrast: 1, longSide: 1, poor: true, reasons }));

const inputArb = fc.record({
  amountSen: fc.integer({ min: 0, max: 10_000_000 }),
  nameConfidence: fc.double({ min: 0, max: 1, noNaN: true }),
  amountConfidence: fc.double({ min: 0, max: 1, noNaN: true }),
  rawAmount: fc.option(fc.oneof(fc.string({ maxLength: 12 }), fc.integer({ min: 0, max: 99999 }).map((n) => (n / 100).toFixed(2))), { nil: undefined }),
  rawName: fc.option(fc.string({ maxLength: 12 }), { nil: undefined }),
});
const qualityArb = fc.option(fc.oneof(poorArb, fc.constant(good)), { nil: null });

describe("hauntReasons", () => {
  it("haunts nothing for a consistent, confident read on a good photo", () => {
    expect(hauntReasons(base, good)).toEqual({ name: [], amount: [] });
    expect(hauntReasons(base, null)).toEqual({ name: [], amount: [] });
  });

  it("P1: a poor-quality page haunts every name and amount cell", () => {
    fc.assert(
      fc.property(fc.array(inputArb, { maxLength: 10 }), poorArb, (rows, q) => {
        for (const row of rows) {
          const r = hauntReasons(row, q);
          expect(r.name.length).toBeGreaterThan(0);
          expect(r.amount.length).toBeGreaterThan(0);
        }
        const verifyRows = rows.map((r, i) => ({
          ...r, id: `r${i}`, date: null, customerName: "A", item: null, isPayment: false,
        }));
        expect(hauntedCells(verifyRows, q)).toHaveLength(rows.length * 2);
      }),
    );
  });

  it("P2: a rawAmount that disagrees with amountSen always haunts the amount", () => {
    fc.assert(
      fc.property(inputArb, fc.string({ maxLength: 12 }), qualityArb, (row, raw, q) => {
        fc.pre(parseRm(raw) !== row.amountSen);
        const r = hauntReasons({ ...row, rawAmount: raw }, q);
        expect(r.amount.length).toBeGreaterThan(0);
        expect(
          r.amount.includes("amount_mismatch") || r.amount.includes("amount_unclear"),
        ).toBe(true);
      }),
    );
  });

  it("haunts an amount that parses to a different value, even at confidence 1", () => {
    const r = hauntReasons({ ...base, amountConfidence: 1, rawAmount: "12.80" }, good);
    expect(r.amount).toEqual(["amount_mismatch"]);
    expect(reasonLabel("amount_mismatch")).toBeTruthy();
  });

  it("haunts empty or '?' raw text, and unparseable raw amounts", () => {
    expect(hauntReasons({ ...base, rawAmount: "" }, good).amount).toEqual(["amount_unclear"]);
    expect(hauntReasons({ ...base, rawAmount: "1?.50" }, good).amount).toEqual(["amount_unclear"]);
    expect(hauntReasons({ ...base, rawAmount: "twelve" }, good).amount).toEqual(["amount_unclear"]);
    expect(hauntReasons({ ...base, rawName: "  " }, good).name).toEqual(["name_unclear"]);
    expect(hauntReasons({ ...base, rawName: "K?k Lina" }, good).name).toEqual(["name_unclear"]);
  });

  it("accepts handwritten styles that parseRm understands", () => {
    expect(hauntReasons({ ...base, rawAmount: "RM12-50" }, good).amount).toEqual([]);
    expect(hauntReasons({ ...base, amountSen: 3500, rawAmount: "35/-" }, good).amount).toEqual([]);
  });

  it("keeps the confidence signal", () => {
    expect(hauntReasons({ ...base, nameConfidence: 0.79 }, good).name).toEqual(["low_confidence"]);
    expect(hauntReasons({ ...base, amountConfidence: 0.8 }, good).amount).toEqual([]);
  });

  it("skips the raw check when there is no raw text (demo readings)", () => {
    const bare = { amountSen: 1250, nameConfidence: 0.95, amountConfidence: 0.95 };
    expect(hauntReasons(bare, good)).toEqual({ name: [], amount: [] });
  });

  it("labels the page reasons", () => {
    expect(hauntReasons(base, poor).amount.map(reasonLabel)).toEqual(["dim photo", "low-resolution photo"]);
    expect(
      hauntReasons(base, { sharpness: 0, contrast: 0, longSide: 0, poor: true, reasons: ["blurry"] }).name.map(reasonLabel),
    ).toEqual(["blurry photo"]);
  });

  it("P3: is deterministic, and haunted means a non-empty reason list", () => {
    fc.assert(
      fc.property(inputArb, qualityArb, (row, q) => {
        const a = hauntReasons(row, q);
        expect(hauntReasons({ ...row }, q)).toEqual(a);
        const rows = [{ ...row, id: "x", date: null, customerName: "A", item: null, isPayment: false }];
        const keys = hauntedCells(rows, q);
        expect(keys.includes(cellKey("x", "name"))).toBe(a.name.length > 0);
        expect(keys.includes(cellKey("x", "amount"))).toBe(a.amount.length > 0);
        // Every reason has a label to show.
        for (const reason of [...a.name, ...a.amount]) expect(reasonLabel(reason).length).toBeGreaterThan(0);
      }),
    );
  });

  it("a poor verdict with no listed reason still gives a reason", () => {
    const odd: PageQuality = { sharpness: 0, contrast: 0, longSide: 0, poor: true, reasons: [] };
    expect(hauntReasons(base, odd).amount.length).toBeGreaterThan(0);
  });

  it("canSave blocks on a poor page until every cell is resolved", () => {
    const rows = [{ ...base, id: "a", date: null, customerName: "A", item: null, isPayment: false }];
    expect(canSave(rows, new Set(), good)).toBe(true);
    expect(canSave(rows, new Set(), poor)).toBe(false);
    expect(canSave(rows, new Set([cellKey("a", "name"), cellKey("a", "amount")]), poor)).toBe(true);
  });
});
