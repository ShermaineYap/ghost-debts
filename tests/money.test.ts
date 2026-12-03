import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatRm, parseRm } from "@/lib/money";

describe("money", () => {
  it("round-trips any non-negative safe integer of sen", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), (n) => {
        expect(parseRm(formatRm(n))).toBe(n);
      }),
    );
  });

  it("parses typical owner input", () => {
    expect(parseRm("12.50")).toBe(1250);
    expect(parseRm("12.5")).toBe(1250);
    expect(parseRm("12")).toBe(1200);
    expect(parseRm("RM 45.50")).toBe(4550);
    expect(parseRm("rm1,250")).toBe(125000);
    expect(parseRm("0.05")).toBe(5);
  });

  it("returns null for anything that is not a plain amount", () => {
    for (const bad of ["", " ", "abc", "-5", "1.234", "1,2", "12.", ".5", "1e3", "NaN", "RM", "9".repeat(20)]) {
      expect(parseRm(bad)).toBeNull();
    }
  });

  it("never returns a negative, fractional or unsafe number", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        const r = parseRm(s);
        expect(r === null || (Number.isSafeInteger(r) && r >= 0)).toBe(true);
      }),
    );
  });

  it("formats with two decimals", () => {
    expect(formatRm(1250)).toBe("RM 12.50");
    expect(formatRm(5)).toBe("RM 0.05");
    expect(formatRm(123456789)).toBe("RM 1,234,567.89");
  });
});
