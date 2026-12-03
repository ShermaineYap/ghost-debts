import { describe, expect, it } from "vitest";
import { scorePage, summarise, type Truth } from "../eval/score";
import type { Reading } from "@/lib/schema";
import type { PageQuality } from "@/lib/quality";

const truth: Truth = {
  rows: [
    { date: null, customerName: "Kak Lina", item: null, amountSen: 1250, isPayment: false },
    { date: null, customerName: "Pak Hamid", item: null, amountSen: 1800, isPayment: false },
  ],
  totalSen: null,
};
// Second amount is wrong, with high confidence and raw text that agrees with it.
const reading: Reading = {
  rows: [
    { date: null, customerName: "Kak Lina", item: null, amountSen: 1250, isPayment: false, nameConfidence: 0.95, amountConfidence: 0.95, rawName: "Kak Lina", rawAmount: "12.50" },
    { date: null, customerName: "Pak Hamid", item: null, amountSen: 1700, isPayment: false, nameConfidence: 0.95, amountConfidence: 0.95, rawName: "Pak Hamid", rawAmount: "17.00" },
  ],
  pageTotalSen: null,
};
const poor: PageQuality = { sharpness: 5, contrast: 90, longSide: 800, poor: true, reasons: ["low_contrast"] };

describe("scorePage uses hauntReasons", () => {
  it("misses a confident, self-consistent misread on a good photo", () => {
    const s = scorePage(truth, reading, null);
    expect(s.wrongFlaggable).toBe(1);
    expect(s.wrongFlagged).toBe(0);
  });

  it("catches it when the photo is poor, at the cost of haunting right cells", () => {
    const s = scorePage(truth, reading, poor);
    expect(s.wrongFlagged).toBe(1);
    expect(s.wrongCells[0].reasons).toEqual(["low_contrast"]);
    expect(s.hauntedButRight).toBe(3);
    expect(summarise([s]).poorPages).toBe(1);
  });

  it("catches a raw amount that disagrees", () => {
    const r: Reading = { ...reading, rows: [reading.rows[0], { ...reading.rows[1], rawAmount: "18.00" }] };
    const s = scorePage(truth, r, null);
    expect(s.wrongFlagged).toBe(1);
    expect(s.wrongCells[0].reasons).toEqual(["amount_mismatch"]);
  });
});
