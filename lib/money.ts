/** Money is integer sen. RM 12.50 is 1250. No floating point arithmetic. */

const PLAIN = /^\d+(\.\d{1,2})?$/;
const GROUPED = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/;
/** Handwritten "35-" or "35/-": whole ringgit, no sen. */
const WHOLE_DASH = /^(\d+)\/?-$/;
/** Handwritten "12-50" (or "12-5", read like "12.5"). */
const RINGGIT_DASH_SEN = /^(\d+)-(\d{1,2})$/;

/**
 * Parse text such as "12.50", "RM 12.5", "RM1,250" or the handwritten styles
 * "12-50", "35-" and "35/-" into sen.
 * Returns null unless the text is a non-negative amount with at most two
 * decimals that fits in a safe integer number of sen.
 */
export function parseRm(input: string): number | null {
  let text = input
    .trim()
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/^rm\s*/i, "");
  const dashed = WHOLE_DASH.exec(text) ?? RINGGIT_DASH_SEN.exec(text);
  if (dashed) text = dashed[2] === undefined ? dashed[1] : `${dashed[1]}.${dashed[2]}`;
  if (GROUPED.test(text)) text = text.replace(/,/g, "");
  if (!PLAIN.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  const sen = BigInt(whole) * BigInt(100) + BigInt(frac.padEnd(2, "0"));
  if (sen > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(sen);
}

/** Format integer sen as "RM 1,250.00". */
export function formatRm(sen: number): string {
  if (!Number.isSafeInteger(sen) || sen < 0) {
    throw new RangeError("sen must be a non-negative safe integer");
  }
  const cents = sen % 100;
  const whole = (sen - cents) / 100; // exact: sen - cents is a multiple of 100
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `RM ${grouped}.${String(cents).padStart(2, "0")}`;
}

/** Like formatRm, but accepts a negative balance: "-RM 5.00". */
export function formatSignedRm(sen: number): string {
  if (!Number.isSafeInteger(sen)) throw new RangeError("sen must be a safe integer");
  return sen < 0 ? `-${formatRm(-sen)}` : formatRm(sen);
}
