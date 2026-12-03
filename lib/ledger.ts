import { canSave, type CellKey } from "./haunt";
import type { PageQuality } from "./quality";
import type { VerifyRow, StoredPage, StoredRow } from "./schema";
import { appendPage, readPages, replacePages, type KeyValueStore } from "./storage";

export type SaveResult =
  | { ok: true; saved: number }
  | { ok: false; reason: "unresolved" | "duplicate" | "storage" };

export interface SaveOptions {
  isSample?: boolean;
  /** Photo quality of the page; a poor photo keeps every cell haunted until resolved. */
  quality?: PageQuality | null;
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
 * haunted cell is unresolved, and refuses a page that is already saved, before
 * writing anything.
 * `rows` must already exclude rows the owner deleted.
 */
export function saveConfirmedPage(
  rows: readonly VerifyRow[],
  resolved: ReadonlySet<CellKey>,
  store: KeyValueStore | null,
  options: SaveOptions = {},
): SaveResult {
  if (!canSave(rows, resolved, options.quality ?? null)) return { ok: false, reason: "unresolved" };
  const current = readPages(store);
  if (!current.ok) return { ok: false, reason: "storage" };
  if (isDuplicatePage(current.pages, rows)) return { ok: false, reason: "duplicate" };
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

// ---- customers and balances ----------------------------------------------
// Pure integer maths on sen. No floating point, no rounding.

/**
 * Identity of a customer: NFKC, all whitespace removed, then case-folded. So
 * "Kak Lina", "kak  lina" and "KAKLINA" are one customer.
 *
 * Whitespace goes before case-mapping because Greek final sigma depends on
 * its neighbours. Case folds through upper case first because some letters
 * expand when upper-cased (a precomposed Greek letter becomes two letters),
 * and lower-casing alone would give "\u1f80" and "\u1f88" different keys.
 */
export function nameKey(name: string): string {
  const fold = (s: string) =>
    s.normalize("NFKC").replace(/\s+/gu, "").toUpperCase().toLowerCase().normalize("NFKC");
  // Folding can create characters that fold again (or whitespace), so repeat until stable.
  let key = fold(name);
  for (let next = fold(key); next !== key; next = fold(key)) key = next;
  return key;
}

export interface Customer {
  key: string;
  /** Trimmed name from the customer's earliest row. */
  name: string;
  /** Debts minus payments. Zero or less means settled. */
  balanceSen: number;
  debtSen: number;
  paidSen: number;
  rows: StoredRow[];
}

/** Customers in first-seen order. */
export function customers(pages: readonly StoredPage[]): Customer[] {
  const byKey = new Map<string, Customer>();
  for (const page of pages) {
    for (const row of page.rows) {
      const key = nameKey(row.customerName);
      let c = byKey.get(key);
      if (!c) {
        c = { key, name: row.customerName.trim(), balanceSen: 0, debtSen: 0, paidSen: 0, rows: [] };
        byKey.set(key, c);
      }
      if (row.isPayment) c.paidSen += row.amountSen;
      else c.debtSen += row.amountSen;
      c.balanceSen = c.debtSen - c.paidSen;
      c.rows.push(row);
    }
  }
  return [...byKey.values()];
}

/** Debts minus payments for one customer. Deliberately computed apart from `customers`. */
export function balanceOf(pages: readonly StoredPage[], key: string): number {
  const rows = pages.flatMap((p) => p.rows).filter((r) => nameKey(r.customerName) === key);
  const debts = rows.filter((r) => !r.isPayment).reduce((sum, r) => sum + r.amountSen, 0);
  const payments = rows.filter((r) => r.isPayment).reduce((sum, r) => sum + r.amountSen, 0);
  return debts - payments;
}

/** Settled customers are "laid to rest". */
export const isSettled = (c: { balanceSen: number }): boolean => c.balanceSen <= 0;

const byName = (a: Customer, b: Customer) =>
  a.name.localeCompare(b.name) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/** Owing customers first, largest balance first; then settled customers by name. */
export function sortCustomers(list: readonly Customer[]): Customer[] {
  const owing = list.filter((c) => !isSettled(c)).sort((a, b) => b.balanceSen - a.balanceSen || byName(a, b));
  const settled = list.filter(isSettled).sort(byName);
  return [...owing, ...settled];
}

/** The ledger after saving one more page. Inputs are not modified. */
export function applyPage(pages: readonly StoredPage[], page: StoredPage): StoredPage[] {
  return [...pages, page];
}

// ---- the same page twice ---------------------------------------------------

interface FingerprintRow {
  date: string | null;
  customerName: string;
  item: string | null;
  amountSen: number;
  isPayment: boolean;
}

/**
 * Identifies a page by what is written on it. Ignores row ids, row order, and
 * letter case and spaces in names, so a re-scan of the same page matches.
 */
export function pageFingerprint(rows: readonly FingerprintRow[]): string {
  const lines = rows.map((r) =>
    JSON.stringify([r.date?.trim() ?? null, nameKey(r.customerName), r.item?.trim() ?? null, r.amountSen, r.isPayment]),
  );
  return JSON.stringify(lines.sort());
}

export function isDuplicatePage(pages: readonly StoredPage[], rows: readonly FingerprintRow[]): boolean {
  const wanted = pageFingerprint(rows);
  return pages.some((p) => pageFingerprint(p.rows) === wanted);
}

// ---- sample pages -----------------------------------------------------------

/** Pages the owner really saved: every page not marked as a sample, in order. */
export function withoutSamples(pages: readonly StoredPage[]): StoredPage[] {
  return pages.filter((p) => !p.isSample);
}

export type ClearResult = { ok: true; removed: number } | { ok: false };

/** Removes sample pages with one write. Does not write when the ledger cannot be read. */
export function clearSamplePages(store: KeyValueStore | null): ClearResult {
  const current = readPages(store);
  if (!current.ok) return { ok: false };
  const kept = withoutSamples(current.pages);
  const removed = current.pages.length - kept.length;
  if (removed === 0) return { ok: true, removed: 0 };
  return replacePages(store, kept) ? { ok: true, removed } : { ok: false };
}

// ---- customer page addresses -------------------------------------------------

/** Path of a customer's page. The id is the URL-encoded name key. */
export const customerPath = (key: string): string => `/customer/${encodeURIComponent(key)}`;

/** Reads the id from the address. Malformed percent-encoding is returned as it came, never thrown. */
export function decodeCustomerId(id: string): string {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}
