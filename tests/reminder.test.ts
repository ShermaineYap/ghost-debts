import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatRm } from "@/lib/money";
import {
  buildReminderText,
  buildWhatsAppLink,
  encodeWaText,
  normalizePhone,
  type Language,
} from "@/lib/reminder";

const language = fc.constantFrom<Language>("ms", "en");
const balance = fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER });
const name = fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim().length > 0);
// Any UTF-16 code unit, so lone surrogates (which pasted text can contain) are covered.
const codeUnit = fc.integer({ min: 0, max: 0xffff }).map((c) => String.fromCharCode(c));
const anyText = fc.oneof(
  fc.string({ unit: codeUnit, maxLength: 80 }),
  fc.string({ unit: "binary", maxLength: 80 }),
  fc.string({ unit: "grapheme", maxLength: 40 }),
  fc.constantFrom("!", "'", "(", ")", "*", "a b&c=d#e?f", "RM 45.50!", "\n", "Kak Lina 你好 🙂"),
);
const phoneDigits = fc
  .tuple(fc.integer({ min: 1, max: 9 }), fc.stringMatching(/^\d{7,14}$/))
  .map(([first, rest]) => `${first}${rest}`);

const ENCODED = /^(?:[A-Za-z0-9\-_.~]|%[0-9A-F]{2})*$/;

describe("buildReminderText", () => {
  it("always contains the formatted balance and the name, in both languages", () => {
    fc.assert(
      fc.property(name, balance, language, (n, b, lang) => {
        const text = buildReminderText({ name: n, balanceSen: b, language: lang });
        expect(text).toContain(formatRm(b));
        expect(text).toContain(n.trim());
      }),
      { numRuns: 500 },
    );
  });

  it("is Malay by default", () => {
    expect(buildReminderText({ name: "Kak Ani", balanceSen: 4550 })).toBe(
      buildReminderText({ name: "Kak Ani", balanceSen: 4550, language: "ms" }),
    );
  });

  it("follows the steering shape in Malay and English", () => {
    expect(buildReminderText({ name: "Kak Ani", balanceSen: 4550 })).toBe(
      "Salam Kak Ani, ini peringatan mesra dari kedai kami. Baki hutang di kedai kami setakat ini ialah RM 45.50. Bila senang nanti, boleh jelaskan ya. Terima kasih!",
    );
    expect(buildReminderText({ name: " Pak Hamid ", balanceSen: 120000, language: "en" })).toBe(
      "Hi Pak Hamid, this is a friendly reminder from our shop. Your balance with us so far is RM 1,200.00. Whenever it is convenient, could you settle it? Thank you!",
    );
  });

  it("never uses threatening, shaming or spooky words", () => {
    const banned = /ghost|haunt|hantu|laid to rest|polis|police|court|mahkamah|segera|immediately|shame|malu|final notice|legal/i;
    fc.assert(
      fc.property(balance, language, (b, lang) => {
        expect(buildReminderText({ name: "Kak Lina", balanceSen: b, language: lang })).not.toMatch(banned);
      }),
    );
  });

  it("throws for a balance that is not a positive safe integer", () => {
    for (const bad of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => buildReminderText({ name: "Kak Lina", balanceSen: bad })).toThrow(RangeError);
    }
  });
});

describe("buildWhatsAppLink", () => {
  it("is a valid wa.me URL for any text, with or without a phone number", () => {
    fc.assert(
      fc.property(anyText, fc.option(phoneDigits, { nil: undefined }), (text, phone) => {
        const link = buildWhatsAppLink(text, phone);
        const url = new URL(link);
        expect(url.protocol).toBe("https:");
        expect(url.host).toBe("wa.me");
        expect(url.pathname).toBe(phone ? `/${phone}` : "/");
        expect(url.searchParams.get("text")).toBe(text.toWellFormed());
        expect([...url.searchParams.keys()]).toEqual(["text"]);
        expect(url.hash).toBe("");
      }),
      { numRuns: 1000 },
    );
  });

  it("leaves no unencoded characters in the text part", () => {
    fc.assert(
      fc.property(anyText, (text) => {
        expect(encodeWaText(text)).toMatch(ENCODED);
        const link = buildWhatsAppLink(text);
        expect(link.slice("https://wa.me/?text=".length)).toMatch(ENCODED);
      }),
      { numRuns: 1000 },
    );
  });

  it("decodes back to the text", () => {
    fc.assert(
      fc.property(anyText, (text) => {
        expect(decodeURIComponent(encodeWaText(text))).toBe(text.toWellFormed());
      }),
      { numRuns: 1000 },
    );
  });

  it("works for the real drafts", () => {
    fc.assert(
      fc.property(name, balance, language, (n, b, lang) => {
        const text = buildReminderText({ name: n, balanceSen: b, language: lang });
        const url = new URL(buildWhatsAppLink(text, "60123456789"));
        expect(url.searchParams.get("text")).toBe(text.toWellFormed());
        expect(url.search).toMatch(/^\?text=(?:[A-Za-z0-9\-_.~]|%[0-9A-F]{2})*$/);
      }),
    );
  });

  it("opens wa.me with only the text when there is no phone number", () => {
    expect(buildWhatsAppLink("Hi!")).toBe("https://wa.me/?text=Hi%21");
    expect(buildWhatsAppLink("Hi!", null)).toBe("https://wa.me/?text=Hi%21");
    expect(buildWhatsAppLink("Hi!", "")).toBe("https://wa.me/?text=Hi%21");
    expect(buildWhatsAppLink("Hi!", "60123456789")).toBe("https://wa.me/60123456789?text=Hi%21");
  });

  it("ignores a phone value that is not 8 to 15 plain digits", () => {
    for (const bad of ["123", "0123456789", "+60123456789", "6012 345", "abc", "1".repeat(16), "60/../x"]) {
      expect(buildWhatsAppLink("hi", bad)).toBe("https://wa.me/?text=hi");
    }
  });
});

describe("normalizePhone", () => {
  it("turns Malaysian numbers into international digits", () => {
    for (const raw of ["012-345 6789", "0123456789", "+60 12-345 6789", "0060123456789", "60123456789", " (012) 345-6789 "]) {
      expect(normalizePhone(raw)).toBe("60123456789");
    }
  });

  it("keeps other international numbers", () => {
    expect(normalizePhone("+65 9123 4567")).toBe("6591234567");
    expect(normalizePhone("0065 9123 4567")).toBe("6591234567");
  });

  it("rejects numbers of the wrong length or shape", () => {
    for (const bad of ["", "   ", "abc", "12345", "+1", "0", "+0123456789", "1".repeat(16), "00"]) {
      expect(normalizePhone(bad)).toBeNull();
    }
  });

  it("returns null or 8 to 15 digits not starting with 0", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (raw) => {
        const out = normalizePhone(raw);
        if (out !== null) expect(out).toMatch(/^[1-9]\d{7,14}$/);
      }),
    );
  });

  it("feeds buildWhatsAppLink a number it accepts", () => {
    const typed = fc.stringMatching(/^[+0-9 ()-]{8,22}$/);
    fc.assert(
      fc.property(typed, (raw) => {
        const out = normalizePhone(raw);
        if (out === null) return;
        expect(new URL(buildWhatsAppLink("hi", out)).pathname).toBe(`/${out}`);
      }),
      { numRuns: 500 },
    );
  });
});
