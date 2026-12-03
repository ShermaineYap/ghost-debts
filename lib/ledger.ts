import { canSave, type CellKey } from "./haunt";
import type { VerifyRow, StoredPage, StoredRow } from "./schema";
import { appendPage, type KeyValueStore } from "./storage";

export type SaveResult =
  | { ok: true; saved: number }
  | { ok: false; reason: "unresolved" | "storage" };

export interface SaveOptions {
  isSample?: boolean;
  now?: Date;
  makeId?: () => string;
}

/** Drops confidence values. The owner's confirmed or corrected values are kept. */
export function toStoredRows(rows: readonly VerifyRow[]): StoredRow[] {
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    customerName: r.customerName.trim(),
    item: r.item,
    amountSen: r.amountSen,
    isPayment: r.isPayment,
  }));
}

/**
 * The only function that writes read rows to the ledger. It refuses while any
 * haunted cell is unresolved, before touching storage.
 * `rows` must already exclude rows the owner deleted.
 */
export function saveConfirmedPage(
  rows: readonly VerifyRow[],
  resolved: ReadonlySet<CellKey>,
  store: KeyValueStore | null,
  options: SaveOptions = {},
): SaveResult {
  if (!canSave(rows, resolved)) return { ok: false, reason: "unresolved" };
  const page: StoredPage = {
    pageId: (options.makeId ?? (() => crypto.randomUUID()))(),
    savedAt: (options.now ?? new Date()).toISOString(),
    isSample: options.isSample ?? false,
    rows: toStoredRows(rows),
  };
  return appendPage(store, page)
    ? { ok: true, saved: page.rows.length }
    : { ok: false, reason: "storage" };
}
