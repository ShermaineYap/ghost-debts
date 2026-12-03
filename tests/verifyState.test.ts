import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canSave, cellKey, hauntedCells } from "@/lib/haunt";
import type { VerifyRow } from "@/lib/schema";
import {
  confirmCell,
  deleteRow,
  editAmount,
  editName,
  initVerifyState,
} from "@/lib/verifyState";
import { verifyRowsArb } from "./helpers";

const row = (id: string, over: Partial<VerifyRow> = {}): VerifyRow => ({
  id,
  date: null,
  customerName: "Pak Hamid",
  item: null,
  amountSen: 1000,
  isPayment: false,
  nameConfidence: 0.5,
  amountConfidence: 0.5,
  ...over,
});

describe("verify state", () => {
  it("confirm resolves only the one cell and keeps the value", () => {
    fc.assert(
      fc.property(verifyRowsArb, fc.nat(), (rows, n) => {
        const haunted = hauntedCells(rows);
        fc.pre(haunted.length > 0);
        const key = haunted[n % haunted.length];
        const s = confirmCell(initVerifyState(rows), key);
        expect([...s.resolved]).toEqual([key]);
        expect(s.rows).toEqual(rows);
      }),
    );
  });

  it("confirm ignores a cell that is not haunted", () => {
    const s0 = initVerifyState([row("a", { nameConfidence: 0.9 })]);
    expect(confirmCell(s0, cellKey("a", "name"))).toBe(s0);
  });

  it("edits a haunted amount and resolves it", () => {
    const s0 = initVerifyState([row("a")]);
    const { state, error } = editAmount(s0, "a", "RM 12.50");
    expect(error).toBeNull();
    expect(state.rows[0].amountSen).toBe(1250);
    expect(state.resolved.has(cellKey("a", "amount"))).toBe(true);
    expect(state.resolved.has(cellKey("a", "name"))).toBe(false);
    expect(canSave(state.rows, state.resolved)).toBe(false);
  });

  it("rejects bad amounts and keeps the cell unresolved", () => {
    const s0 = initVerifyState([row("a")]);
    for (const bad of ["", "abc", "-3", "1.999", "NaN"]) {
      const { state, error } = editAmount(s0, "a", bad);
      expect(error).not.toBeNull();
      expect(state).toBe(s0);
    }
  });

  it("rejects an empty name, trims a good one", () => {
    const s0 = initVerifyState([row("a")]);
    expect(editName(s0, "a", "   ").error).not.toBeNull();
    expect(editName(s0, "a", "   ").state).toBe(s0);
    const ok = editName(s0, "a", "  Kak Ani ");
    expect(ok.state.rows[0].customerName).toBe("Kak Ani");
    expect(ok.state.resolved.has(cellKey("a", "name"))).toBe(true);
  });

  it("editing a cell that is not haunted keeps the page savable", () => {
    const s0 = initVerifyState([row("a", { nameConfidence: 0.95, amountConfidence: 0.95 })]);
    expect(canSave(s0.rows, s0.resolved)).toBe(true);
    const { state } = editName(s0, "a", "Kak Ani");
    expect(canSave(state.rows, state.resolved)).toBe(true);
  });

  it("a deleted row no longer blocks saving", () => {
    const s0 = initVerifyState([row("a"), row("b", { nameConfidence: 1, amountConfidence: 1 })]);
    expect(canSave(s0.rows, s0.resolved)).toBe(false);
    const s1 = deleteRow(s0, "a");
    expect(s1.rows.map((r) => r.id)).toEqual(["b"]);
    expect(canSave(s1.rows, s1.resolved)).toBe(true);
  });

  it("property: resolving every haunted cell by confirm makes the page savable", () => {
    fc.assert(
      fc.property(verifyRowsArb, (rows) => {
        let s = initVerifyState(rows);
        for (const key of hauntedCells(rows)) s = confirmCell(s, key);
        expect(canSave(s.rows, s.resolved)).toBe(true);
      }),
    );
  });
});

describe("poor photo", () => {
  it("keeps every cell haunted until resolved, and confirm works on them", async () => {
    const { initVerifyState, confirmCell } = await import("@/lib/verifyState");
    const { unresolvedCells, cellKey } = await import("@/lib/haunt");
    const rows = [{
      id: "a", date: null, customerName: "A", item: null, amountSen: 100, isPayment: false,
      nameConfidence: 1, amountConfidence: 1, rawAmount: "1.00", rawName: "A",
    }];
    const quality = { sharpness: 0, contrast: 0, longSide: 500, poor: true, reasons: ["low_resolution" as const] };
    const st = initVerifyState(rows, quality);
    expect(unresolvedCells(st.rows, st.resolved, st.quality)).toHaveLength(2);
    const next = confirmCell(confirmCell(st, cellKey("a", "name")), cellKey("a", "amount"));
    expect(unresolvedCells(next.rows, next.resolved, next.quality)).toHaveLength(0);
    expect(unresolvedCells(initVerifyState(rows).rows, new Set())).toHaveLength(0);
  });
});
