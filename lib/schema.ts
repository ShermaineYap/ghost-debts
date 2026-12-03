import { z } from "zod";

/** One notebook line as read by the model. Amounts are integer sen. */
export const rowSchema = z.object({
  date: z.string().nullable(),
  customerName: z.string().trim().min(1),
  item: z.string().nullable(),
  amountSen: z.int().nonnegative(),
  isPayment: z.boolean(),
  nameConfidence: z.number().min(0).max(1),
  amountConfidence: z.number().min(0).max(1),
  /** The amount exactly as written, before conversion. Absent in demo and older readings. */
  rawAmount: z.string().optional(),
  /** The name exactly as written. Absent in demo and older readings. */
  rawName: z.string().optional(),
});

/** What the model returns for one page. */
export const readingSchema = z.object({
  rows: z.array(rowSchema),
  pageTotalSen: z.int().nonnegative().nullable(),
});

/**
 * A live model reading: every row must carry its raw text, so the
 * cross-check in `hauntReasons` can never be skipped by a missing field.
 */
export const liveReadingSchema = z.object({
  rows: z.array(rowSchema.extend({ rawAmount: z.string(), rawName: z.string() })),
  pageTotalSen: z.int().nonnegative().nullable(),
});

/** A row as saved to the ledger: no confidence values, no image. */
export const storedRowSchema = z.object({
  id: z.string().min(1),
  date: z.string().nullable(),
  customerName: z.string().trim().min(1),
  item: z.string().nullable(),
  amountSen: z.int().nonnegative(),
  isPayment: z.boolean(),
});

export const storedPageSchema = z.object({
  pageId: z.string().min(1),
  savedAt: z.string().min(1),
  isSample: z.boolean(),
  rows: z.array(storedRowSchema),
});

export type Row = z.infer<typeof rowSchema>;
export type Reading = z.infer<typeof readingSchema>;
export type StoredRow = z.infer<typeof storedRowSchema>;
export type StoredPage = z.infer<typeof storedPageSchema>;

/** A row on the verify screen: a validated row plus a client-side id. */
export type VerifyRow = Row & { id: string };

export function toVerifyRows(
  reading: Reading,
  makeId: () => string = () => crypto.randomUUID(),
): VerifyRow[] {
  return reading.rows.map((row) => ({ ...row, id: makeId() }));
}
