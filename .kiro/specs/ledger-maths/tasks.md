# Implementation plan: ledger-maths

Commit after each numbered group. Run `npm test` before each commit.

- [x] 1. Amounts the way owners write them
  - [x] 1.1 Extend `parseRm` in `lib/money.ts` for `35-`, `35/-`, `12-50`, `12-5`, en/em dash. Add `formatSignedRm`.
    - _Requirements: 4.1 to 4.4_
  - [x] 1.2 Property tests: `parseRm(formatRm(n)) === n`; every handwritten style gives the same sen; arbitrary strings give null or a safe non-negative integer. Example tests for the five styles in the brief and the existing rejections.
    - _Requirements: 4.5, 4.6, 4.7, 10.1_

- [x] 2. Customers, balances and applying a page
  - [x] 2.1 `lib/ledger.ts`: `nameKey`, `customers`, `balanceOf`, `isSettled`, `sortCustomers`, `applyPage`.
    - _Requirements: 1.1 to 1.4, 2.1, 2.3, 2.5, 3.1, 3.4, 8.8_
  - [x] 2.2 Property tests: nameKey idempotent and case/space-invariant; balance equals debts minus payments and matches `customers`; balances sum to the net of all rows; `applyPage` leaves other customers alone and changes present ones by their page net; `sortCustomers` order.
    - _Requirements: 1.2, 1.3, 2.2, 2.3, 3.2, 3.3_

- [x] 3. Refuse the same page twice, clear samples
  - [x] 3.1 `pageFingerprint`, `isDuplicatePage`, `withoutSamples` in `lib/ledger.ts`; `saveConfirmedPage` refuses with `duplicate` before any write.
    - _Requirements: 5.1, 5.2, 9.5_
  - [x] 3.2 `replacePages` in `lib/storage.ts` (one write) and `clearSamplePages(store)` in `lib/ledger.ts`: no write when unreadable. It lives in the ledger module because `storage.ts` must not import `ledger.ts`.
    - _Requirements: 9.2, 9.3, 9.4_
  - [x] 3.3 Property and unit tests: second save refused with shuffled rows, new ids and re-cased names, store unchanged; different content both save; sample savable again after clearing; clear keeps order and writes once.
    - _Requirements: 5.3, 5.4, 5.6, 9.2 to 9.5_

- [x] 4. Reconcile
  - [x] 4.1 `lib/reconcile.ts`: `netSum`, `applyFix`, `reconcile` with the scoring in the design.
    - _Requirements: 6.1 to 6.6, 6.8_
  - [x] 4.2 Property tests: mismatch iff net differs; difference field; the likely row's fix reconciles; one perturbed row on a consistent page gives a working fix; input not mutated. Unit test pinning the sample page result (net 6465, total 6365, difference -100, likely row Auntie Mei, fix RM 7.90). The sample total was changed from 9565 to 6365 (JSON and SVG) so the demo has a clear culprit.
    - _Requirements: 6.2, 6.3, 6.5, 6.7, 6.8_

- [x] 5. Screens
  - [x] 5.1 `components/ReconcileCard.tsx` and wire into `RowVerifier` and `ScanFlow` (pass `pageTotalSen`, show duplicate message).
    - _Requirements: 5.5, 7.1 to 7.7_
  - [x] 5.2 `components/LedgerHome.tsx` and use it in `app/page.tsx`: owing list with total, "Laid to rest", empty state, unreadable state, Snap a page, Clear sample pages with confirm.
    - _Requirements: 8.1 to 8.7, 9.1, 9.6_

- [x] 6. Checks
  - [x] 6.1 `npm test`, `npm run lint`, `npm run build`. Confirm `lib/ledger.ts`, `lib/reconcile.ts`, `lib/money.ts` import nothing from React or Next and do not touch `window`.
    - _Requirements: 10.2, 10.3_
