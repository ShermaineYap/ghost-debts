import { formatRm } from "./money";

/** Pure builders for a reminder. The app only makes a link; the owner presses send in WhatsApp. */

export type Language = "ms" | "en";

export interface ReminderInput {
  /** Customer's display name, put in the greeting as written. */
  name: string;
  /** Amount owed. Must be a positive safe integer of sen. */
  balanceSen: number;
  /** Defaults to Malay. */
  language?: Language;
}

/** A polite neighbour's reminder. No threats, no deadlines, no spooky words. */
export function buildReminderText({ name, balanceSen, language = "ms" }: ReminderInput): string {
  if (!Number.isSafeInteger(balanceSen) || balanceSen <= 0) {
    throw new RangeError("balanceSen must be a positive safe integer");
  }
  const who = name.trim();
  const amount = formatRm(balanceSen);
  if (language === "en") {
    return (
      `Hi ${who}, this is a friendly reminder from our shop. ` +
      `Your balance with us so far is ${amount}. ` +
      `Whenever it is convenient, could you settle it? Thank you!`
    );
  }
  return (
    `Salam ${who}, ini peringatan mesra dari kedai kami. ` +
    `Baki hutang di kedai kami setakat ini ialah ${amount}. ` +
    `Bila senang nanti, boleh jelaskan ya. Terima kasih!`
  );
}

const MIN_DIGITS = 8;
const MAX_DIGITS = 15;

/**
 * Turn what the owner typed into digits for wa.me: international form, no
 * "+", no leading zeros. Numbers starting with 0 are taken as Malaysian (60).
 * Returns null when the result is not 8 to 15 digits.
 */
export function normalizePhone(raw: string): string | null {
  const text = raw.trim();
  let digits = text.replace(/\D/g, "");
  if (text.startsWith("+")) {
    // already international
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0")) {
    digits = `60${digits.slice(1)}`;
  }
  if (digits.length < MIN_DIGITS || digits.length > MAX_DIGITS || digits.startsWith("0")) return null;
  return digits;
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * Percent-encode text for the `text` parameter of a wa.me link. Everything
 * except letters, digits and `- _ . ~` becomes %XX (UTF-8).
 *
 * `encodeURIComponent` alone is not enough: it leaves `! ' ( ) *` as they are,
 * and it throws a URIError on a lone surrogate (pasted text can have one).
 * Lone surrogates are swapped for U+FFFD first (a regex, because
 * `String.prototype.toWellFormed` is missing on older Android WebViews).
 */
export function encodeWaText(text: string): string {
  return encodeURIComponent(text.replace(LONE_SURROGATE, "\uFFFD")).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** `https://wa.me/<digits>?text=...`, or `https://wa.me/?text=...` without a number. */
export function buildWhatsAppLink(text: string, phoneDigits?: string | null): string {
  const valid =
    phoneDigits != null &&
    /^[1-9]\d*$/.test(phoneDigits) &&
    phoneDigits.length >= MIN_DIGITS &&
    phoneDigits.length <= MAX_DIGITS;
  return `https://wa.me/${valid ? phoneDigits : ""}?text=${encodeWaText(text)}`;
}
