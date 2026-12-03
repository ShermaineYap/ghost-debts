/** Money is integer sen. RM 12.50 is 1250. No floating point arithmetic. */

const PLAIN = /^\d+(\.\d{1,2})?$/;
const GROUPED = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/;

/**
 * Parse text such as "12.50", "RM 12.5", "RM1,250" into sen.
 * Returns null unless the text is a non-negative amount with at most two
 * decimals that fits in a safe integer number of sen.
 */
export function parseRm(input: string): number | null {
  let text = input.trim().replace(/^rm\s*/i, "");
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
  const whole = Math.floor(sen / 100);
  const cents = sen % 100;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `RM ${grouped}.${String(cents).padStart(2, "0")}`;
}
