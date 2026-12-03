import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cellKey, hauntedCells, canSave, type CellKey } from "@/lib/haunt";
import { saveConfirmedPage } from "@/lib/ledger";
import { KEYS, readPages, type KeyValueStore } from "@/lib/storage";
import type { VerifyRow } from "@/lib/schema";
import { verifyRowsArb } from "./helpers";

class FakeStore implements KeyValueStore {
  data = new Map<string, string>();
  writes = 0;
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.writes++;
    this.data.set(k, v);
  }
}

const row = (over: Partial<VerifyRow> = {}): VerifyRow => ({
  id: "r1",
  date: "3/12",
  customerName: "Kak Lina",
  item: "gula",
  amountSen: 450,
  isPayment: false,
  nameConfidence: 0.95,
  amountConfidence: 0.95,
  ...over,
});

describe("saveConfirmedPage", () => {
  it("refuses and leaves storage untouched whenever canSave is false", () => {
    fc.assert(
      fc.property(
        verifyRowsArb,
        fc.infiniteStream(fc.boolean()),
        (rows, coin) => {
          const it = coin[Symbol.iterator]();
          const resolved = new Set<CellKey>(
            hauntedCells(rows).filter(() => it.next().value as boolean),
          );
          fc.pre(!canSave(rows, resolved));
          const store = new FakeStore();
          store.data.set(KEYS.pages, "[]");
          const result = saveConfirmedPage(rows, resolved, store);
          expect(result).toEqual({ ok: false, reason: "unresolved" });
          expect(store.writes).toBe(0);
          expect(store.data.get(KEYS.pages)).toBe("[]");
        },
      ),
    );
  });

  it("saves the corrected values, without confidence, when everything is resolved", () => {
    const store = new FakeStore();
    const rows = [row({ customerName: "Kak Lina (corrected)", amountSen: 1250, nameConfidence: 0.4 })];
    const resolved = new Set<CellKey>([cellKey("r1", "name")]);
    const result = saveConfirmedPage(rows, resolved, store, { makeId: () => "page-1", isSample: true });
    expect(result).toEqual({ ok: true, saved: 1 });
    const raw = store.data.get(KEYS.pages)!;
    expect(raw).not.toMatch(/onfidence/);
    const read = readPages(store);
    expect(read.ok && read.pages[0].rows[0]).toEqual({
      id: "r1", date: "3/12", customerName: "Kak Lina (corrected)", item: "gula", amountSen: 1250, isPayment: false,
    });
    expect(read.ok && read.pages[0].isSample).toBe(true);
  });

  it("appends to earlier pages", () => {
    const store = new FakeStore();
    saveConfirmedPage([row()], new Set(), store, { makeId: () => "a" });
    saveConfirmedPage([row({ id: "r2", amountSen: 999 })], new Set(), store, { makeId: () => "b" });
    const read = readPages(store);
    expect(read.ok && read.pages.map((p) => p.pageId)).toEqual(["a", "b"]);
  });

  it("reports a storage error and keeps earlier data when the write fails", () => {
    const store = new FakeStore();
    saveConfirmedPage([row()], new Set(), store, { makeId: () => "a" });
    const before = store.data.get(KEYS.pages);
    store.setItem = () => {
      throw new Error("quota");
    };
    const result = saveConfirmedPage([row({ id: "r2", amountSen: 999 })], new Set(), store);
    expect(result).toEqual({ ok: false, reason: "storage" });
    expect(store.data.get(KEYS.pages)).toBe(before);
  });

  it("reports a storage error when there is no storage", () => {
    expect(saveConfirmedPage([row()], new Set(), null)).toEqual({ ok: false, reason: "storage" });
  });
});
