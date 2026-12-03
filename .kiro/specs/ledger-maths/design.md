# Design: ledger-maths

## Overview

```
saved pages (localStorage, via lib/storage.ts)
   |-- lib/ledger.ts     nameKey, customers, balanceOf, sortCustomers,
   |                     applyPage, pageFingerprint, isDuplicatePage,
   |                     withoutSamples, saveConfirmedPage (now refuses duplicates)
   |-- lib/reconcile.ts  reconcile(rows, pageTotalSen) -> Reconcile_Result
   |-- lib/money.ts      parseRm (handwritten styles), formatRm, formatSignedRm
UI
   |-- components/LedgerHome.tsx   customers by balance, "Laid to rest", clear samples
   |-- components/ReconcileCard.tsx  result on the verify screen
```

Everything under `lib/` stays pure and testable in Vitest's node environment. Components read storage with `useSyncExternalStore` (the same pattern `CaptureStep` uses).

## Decisions

| Decision | Choice | Reason |
|---|---|---|
| Customer identity | `nameKey` = NFKC, lower-case, strip all whitespace. | The brief asks for case- and space-insensitive matching. NFKC folds width variants (full-width Latin) cheaply. No fuzzy matching: a wrong merge hides a debt. |
| Customer id in URLs | `encodeURIComponent(nameKey)` | Readable, stateless, no id table to keep in storage. Decoded with a guarded `decodeURIComponent`. |
| Balance sign | Debts minus payments; may be negative. `Settled` means `<= 0`. | Overpayment is real; clamping to 0 would silently lose money. `formatRm` throws on negatives, so a `formatSignedRm` is added. |
| Display name | Trimmed name of the customer's earliest row. | Stable across later spelling variants. |
| Duplicate detection | Fingerprint computed from stored rows on demand: sorted JSON of `[date, nameKey, item, amountSen, isPayment]`. No schema change. | Works for pages already saved. Ignores ids, order, case and spaces. Rows differ only when content differs. |
| Empty page | `saveConfirmedPage` still saves nothing useful for zero rows; the verify screen already blocks it. The fingerprint of an empty page is the empty list, so a second empty save would be refused. | Avoids a special case. |
| Reconcile input | `{ id, amountSen, isPayment, amountConfidence? }[]` | Works on `VerifyRow` before saving. Confidence is only a tie-break. |
| Reconcile definition | `net = sum(debts) - sum(payments)`; mismatch iff `net !== pageTotalSen`. | Exactly the brief. |
| Overflow | Sums use plain numbers. Row amounts are safe integers; a page or ledger large enough to exceed 2^53 sen (about RM 90 trillion) is not realistic. Tests bound amounts to 10^9 sen per row. | Keeps the maths simple. |

## Interfaces

```ts
// lib/ledger.ts
export const nameKey: (name: string) => string;
export interface Customer { key: string; name: string; balanceSen: number; debtSen: number; paidSen: number; rows: StoredRow[] }
export function customers(pages: readonly StoredPage[]): Customer[];   // unsorted, first-seen order
export function balanceOf(pages: readonly StoredPage[], key: string): number;
export const isSettled: (c: { balanceSen: number }) => boolean;       // balanceSen <= 0
export function sortCustomers(list: readonly Customer[]): Customer[];  // owing desc then name, then settled by name
export function applyPage(pages: readonly StoredPage[], page: StoredPage): StoredPage[];
export function pageFingerprint(rows: readonly { date: string|null; customerName: string; item: string|null; amountSen: number; isPayment: boolean }[]): string;
export function isDuplicatePage(pages, rows): boolean;
export function withoutSamples(pages): StoredPage[];
export type SaveResult = { ok: true; saved: number } | { ok: false; reason: "unresolved" | "duplicate" | "storage" };

// lib/reconcile.ts
export type Fix = { type: "set-amount"; amountSen: number } | { type: "flip-type" };
export type LikelyReason = "extra-row" | "flipped-type" | "digit-misread" | "amount-differs" | "least-certain";
export interface LikelyRow { rowId: string; reason: LikelyReason; fix: Fix | null }
export type ReconcileResult =
  | { status: "no-total" }
  | { status: "match"; netSen: number; totalSen: number }
  | { status: "mismatch"; netSen: number; totalSen: number; differenceSen: number; likely: LikelyRow | null };
export function netSum(rows): number;
export function applyFix(rows, rowId, fix): rows;   // used by tests and by the message
export function reconcile(rows, pageTotalSen: number | null): ReconcileResult;
```

### nameKey

`name.normalize("NFKC").toLowerCase().replace(/\s+/gu, "")`. Idempotence is a tested property, because lower-casing can change length for a few characters and NFKC after lower-casing can differ from before. If the property finds a counterexample, the fix is to normalise again after lower-casing until stable (one extra pass is enough in practice) and record it in the tasks.

### customers / balanceOf

One pass over pages and rows into a `Map<key, Customer>`. `balanceOf` is a separate, deliberately naive implementation (filter, then sum debts and payments) so the property test compares two independent computations.

### applyPage

`[...pages, page]`. The "no other customer changes" property follows from balances being a per-key sum, and the test checks it against `balanceOf`.

### saveConfirmedPage

Order of checks: `canSave` (unresolved), then read pages (failure is `storage`), then `isDuplicatePage` (`duplicate`), then one `appendPage` write. The duplicate check happens before any write.

### reconcile

`d = total - net`. If `d === 0` then match. Otherwise for each row compute candidate fixes:

- set-amount: debt `amount + d`, payment `amount - d`. Valid when `>= 0`.
- flip-type: toggling a row changes net by `+2a` (payment to debt) or `-2a` (debt to payment). Valid when that equals `d`.

Score (lower is better):

| Score | Reason | Test |
|---|---|---|
| 0 | extra-row | valid set-amount to 0 (the row's amount alone explains the difference) |
| 1 | flipped-type | valid flip-type |
| 2 | digit-misread | valid set-amount, same number of digits, differing in exactly one digit |
| 3 | amount-differs | valid set-amount |
| 4 | least-certain | no valid fix; fix is null |

Ties: lower `amountConfidence` (missing counts as 1), then earlier index. With no rows, `likely` is null. Cases scoring 4 are only chosen when no row scores 0 to 3, so the fix is null only when no row can be fixed by one change (for example, written total lower than the net and every row is a debt smaller than the difference).

### Money parsing

`parseRm` first normalises: trim, replace en-dash and em-dash with `-`, strip a leading `rm` (any case) and spaces. Then:

1. `^\d+/?-$` : whole ringgit (`35-`, `35/-`).
2. `^\d+-\d{1,2}$` : ringgit-dash-sen, treated like a decimal.
3. Existing plain and grouped decimal forms.

A leading `-` does not match any form, so `-5` stays null. `12-5` means 12.50, same as `12.5`.

Add `formatSignedRm(sen)`: `formatRm(abs)` with a leading `-` when negative. Used only where a balance may be negative.

### UI

`LedgerHome` reads the raw string for `gd:pages` through `useSyncExternalStore` (stable snapshot is a string), parses it with `readPages`-equivalent logic, derives customers with `useMemo`. Sections: "Still owed" (with total), "Laid to rest" (a collapsed `<details>` is not used; a plain list), an empty state, a read-error state. "Clear sample pages" uses `window.confirm`, then `clearSamplePages(store)` in `lib/ledger.ts` (read, filter, one write through `replacePages` in `lib/storage.ts`), then dispatches the `gd-change` event so the list refreshes. `ReconcileCard` renders a `ReconcileResult` with icon + text.

`RowVerifier` computes `reconcile(state.rows, pageTotalSen)` and renders `ReconcileCard` above the sticky Save footer area. `RowVerifier` receives `pageTotalSen` as a new prop; `ScanFlow` passes `page.reading.pageTotalSen`. `ScanFlow` maps the new `duplicate` reason to a message.

### Sample page and reconcile

The sample page used to write a total of 9565 (RM 95.65), RM 31.00 above its rows, so the pointer had no clear culprit. The total is now 6365 (RM 63.65, in both the JSON and the SVG), RM 1.00 below the rows' net of 6465, as if one reading were a ringgit too high. The pointer then lands on Auntie Mei's RM 8.90 (the least certain amount) and suggests RM 7.90. A test pins this.

## Error handling

| Case | Behaviour |
|---|---|
| Stored pages unreadable | Home says the ledger could not be read; no write is attempted by clear or save. |
| Duplicate page | Save refused with reason `duplicate`, message "This page is already in your ledger. Nothing was saved." |
| Clear write fails | "Nothing was cleared." Data unchanged. |
| Negative balance | Shown as paid in advance and counted as laid to rest. |

## Testing strategy

fast-check properties in `tests/ledger-maths.test.ts`, `tests/reconcile.test.ts`, `tests/money.test.ts`:

1. Balance equals debts minus payments (two independent computations) and sums to the page net.
2. Other customers unchanged by `applyPage`; appearing customers change by their page net.
3. `parseRm` for every style round-trips; `parseRm(formatRm(n)) === n`; arbitrary strings give null or a safe non-negative integer.
4. Save twice is refused, with shuffled rows, new ids and re-cased names; unchanged store.
5. `reconcile` mismatch iff net differs; the fix reconciles; one perturbed row on a consistent page is pointed at with a working fix.

Also: `nameKey` idempotence and case/space invariance, `sortCustomers` order, `withoutSamples`, `clearSamplePages` with a fake store (write count 1, failing write leaves data), sample page reconcile result.

UI is checked manually and with `next build` and `eslint`. No component test dependencies are added.

## Out of scope

Fuzzy name matching, merging customers by hand, editing saved rows, per-customer phone storage, multi-currency, undo of a save.
