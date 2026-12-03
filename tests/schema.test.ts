import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { liveReadingSchema, readingSchema } from "@/lib/schema";
import { readingArb, rowArb } from "./helpers";

describe("readingSchema", () => {
  it("accepts every generated valid reading", () => {
    fc.assert(
      fc.property(readingArb, (reading) => {
        expect(readingSchema.safeParse(reading).success).toBe(true);
      }),
    );
  });

  const badValues: Array<[string, unknown]> = [
    ["amountSen", 12.5],
    ["amountSen", -1],
    ["amountSen", Number.NaN],
    ["amountSen", Number.MAX_SAFE_INTEGER + 2],
    ["amountSen", "100"],
    ["customerName", ""],
    ["customerName", "   "],
    ["customerName", 5],
    ["isPayment", "yes"],
    ["nameConfidence", -0.01],
    ["nameConfidence", 1.01],
    ["nameConfidence", Number.NaN],
    ["amountConfidence", -0.01],
    ["amountConfidence", 1.01],
    ["amountConfidence", Number.NaN],
    ["date", 5],
    ["item", 5],
  ];

  it("rejects a reading with any one field made invalid", () => {
    fc.assert(
      fc.property(
        readingArb.filter((r) => r.rows.length > 0),
        fc.constantFrom(...badValues),
        (reading, [field, bad]) => {
          const rows = reading.rows.map((r, i) =>
            i === 0 ? { ...r, [field]: bad } : r,
          );
          expect(readingSchema.safeParse({ ...reading, rows }).success).toBe(
            false,
          );
        },
      ),
    );
  });

  it("rejects a row with any required field missing", () => {
    const fields = Object.keys(
      // one example row to get the field names
      fc.sample(rowArb, 1)[0],
    );
    fc.assert(
      fc.property(rowArb, fc.constantFrom(...fields), (row, field) => {
        const copy: Record<string, unknown> = { ...row };
        delete copy[field];
        expect(
          readingSchema.safeParse({ rows: [copy], pageTotalSen: null }).success,
        ).toBe(false);
      }),
    );
  });

  it("rejects a bad pageTotalSen and a missing pageTotalSen", () => {
    expect(readingSchema.safeParse({ rows: [], pageTotalSen: 1.5 }).success).toBe(false);
    expect(readingSchema.safeParse({ rows: [], pageTotalSen: -5 }).success).toBe(false);
    expect(readingSchema.safeParse({ rows: [] }).success).toBe(false);
    expect(readingSchema.safeParse({ rows: [], pageTotalSen: null }).success).toBe(true);
  });
});

describe("liveReadingSchema", () => {
  const row = {
    date: null, customerName: "A", item: null, amountSen: 100, isPayment: false,
    nameConfidence: 0.9, amountConfidence: 0.9,
  };
  it("requires rawAmount and rawName on every row; readingSchema does not", () => {
    expect(readingSchema.safeParse({ rows: [row], pageTotalSen: null }).success).toBe(true);
    expect(liveReadingSchema.safeParse({ rows: [row], pageTotalSen: null }).success).toBe(false);
    expect(
      liveReadingSchema.safeParse({ rows: [{ ...row, rawAmount: "1.00" }], pageTotalSen: null }).success,
    ).toBe(false);
    expect(
      liveReadingSchema.safeParse({ rows: [{ ...row, rawAmount: "1.00", rawName: "A" }], pageTotalSen: null }).success,
    ).toBe(true);
  });
});
