import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatRm, formatSignedRm, parseRm } from "@/lib/money";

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

  it("parses the handwritten styles from the notebook", () => {
    expect(parseRm("RM12.50")).toBe(1250);
    expect(parseRm("12.5")).toBe(1250);
    expect(parseRm("12-50")).toBe(1250);
    expect(parseRm("35-")).toBe(3500);
    expect(parseRm("RM 3")).toBe(300);
    expect(parseRm("35/-")).toBe(3500);
    expect(parseRm(" Rm 12\u201350 ")).toBe(1250);
    expect(parseRm("12\u201450")).toBe(1250);
    expect(parseRm("12-5")).toBe(parseRm("12.5"));
    expect(parseRm("12-05")).toBe(1205);
  });

  it("still rejects malformed dash forms", () => {
    for (const bad of ["-", "-50", "-5-", "12-500", "12--50", "12-5-", "1-2-3", "-12-50", "35/", "/-", "12/50", "RM-"]) {
      expect(parseRm(bad)).toBeNull();
    }
  });

  it("reads every handwritten style of an amount as the same sen", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999_999_999_999 }), (n) => {
        const ringgit = Math.floor(n / 100);
        const sen = n % 100;
        const two = String(sen).padStart(2, "0");
        const styles = [`RM${ringgit}.${two}`, `rm ${ringgit}.${two}`, `${ringgit}-${two}`, `RM ${ringgit}-${two}`];
        if (sen % 10 === 0) styles.push(`${ringgit}.${sen / 10}`, `RM${ringgit}.${sen / 10}`, `${ringgit}-${sen / 10}`);
        if (sen === 0) styles.push(`${ringgit}-`, `${ringgit}/-`, `RM ${ringgit}`, `RM${ringgit}-`, `${ringgit}`);
        for (const style of styles) expect(parseRm(style), style).toBe(n);
      }),
    );
  });

  it("formats a negative balance with a leading minus", () => {
    expect(formatSignedRm(-500)).toBe("-RM 5.00");
    expect(formatSignedRm(0)).toBe("RM 0.00");
    expect(formatSignedRm(1250)).toBe("RM 12.50");
    expect(() => formatSignedRm(1.5)).toThrow(RangeError);
  });
});
