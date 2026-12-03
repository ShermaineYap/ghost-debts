import fc from "fast-check";
import type { Reading, Row, VerifyRow } from "@/lib/schema";

const confidence = fc.double({ min: 0, max: 1, noNaN: true });
const name = fc
  .string({ minLength: 1, maxLength: 30 })
  .filter((s) => s.trim().length > 0);

export const rowArb: fc.Arbitrary<Row> = fc.record({
  date: fc.option(fc.string({ maxLength: 12 }), { nil: null }),
  customerName: name,
  item: fc.option(fc.string({ maxLength: 30 }), { nil: null }),
  amountSen: fc.integer({ min: 0, max: 100_000_000 }),
  isPayment: fc.boolean(),
  nameConfidence: confidence,
  amountConfidence: confidence,
});

export const readingArb: fc.Arbitrary<Reading> = fc.record({
  rows: fc.array(rowArb, { maxLength: 20 }),
  pageTotalSen: fc.option(fc.integer({ min: 0, max: 1_000_000_000 }), {
    nil: null,
  }),
});

/** Rows with unique ids, so cell keys do not collide. */
export const verifyRowsArb: fc.Arbitrary<VerifyRow[]> = fc
  .array(rowArb, { maxLength: 15 })
  .map((rows) => rows.map((r, i) => ({ ...r, id: `r${i}` })));
