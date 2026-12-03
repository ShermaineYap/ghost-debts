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
