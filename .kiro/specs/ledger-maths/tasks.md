# Implementation plan: ledger-maths

Commit after each numbered group. Run `npm test` before each commit.

- [ ] 1. Amounts the way owners write them
  - [ ] 1.1 Extend `parseRm` in `lib/money.ts` for `35-`, `35/-`, `12-50`, `12-5`, en/em dash. Add `formatSignedRm`.
    - _Requirements: 4.1 to 4.4_
  - [ ] 1.2 Property tests: `parseRm(formatRm(n)) === n`; every handwritten style gives the same sen; arbitrary strings give null or a safe non-negative integer. Example tests for the five styles in the brief and the existing rejections.
    - _Requirements: 4.5, 4.6, 4.7, 10.1_

- [ ] 2. Customers, balances and applying a page
  - [ ] 2.1 `lib/ledger.ts`: `nameKey`, `customers`, `balanceOf`, `isSettled`, `sortCustomers`, `applyPage`.
    - _Requirements: 1.1 to 1.4, 2.1, 2.3, 2.5, 3.1, 3.4, 8.8_
  - [ ] 2.2 Property tests: nameKey idempotent and case/space-invariant; balance equals debts minus payments and matches `customers`; balances sum to the net of all rows; `applyPage` leaves other customers alone and changes present ones by their page net; `sortCustomers` order.
    - _Requirements: 1.2, 1.3, 2.2, 2.3, 3.2, 3.3_

- [ ] 3. Refuse the same page twice, clear samples
  - [ ] 3.1 `pageFingerprint`, `isDuplicatePage`, `withoutSamples` in `lib/ledger.ts`; `saveConfirmedPage` refuses with `duplicate` before any write.
    - _Requirements: 5.1, 5.2, 9.5_
  - [ ] 3.2 `clearSamplePages(store)` in `lib/storage.ts`: one write, no write when unreadable.
    - _Requirements: 9.2, 9.3, 9.4_
  - [ ] 3.3 Property and unit tests: second save refused with shuffled rows, new ids and re-cased names, store unchanged; different content both save; sample savable again after clearing; clear keeps order and writes once.
    - _Requirements: 5.3, 5.4, 5.6, 9.2 to 9.5_

- [ ] 4. Reconcile
  - [ ] 4.1 `lib/reconcile.ts`: `netSum`, `applyFix`, `reconcile` with the scoring in the design.
    - _Requirements: 6.1 to 6.6, 6.8_
  - [ ] 4.2 Property tests: mismatch iff net differs; difference field; the likely row's fix reconciles; one perturbed row on a consistent page gives a working fix; input not mutated. Unit test pinning the sample page result (net 6465, total 9565, difference 3100).
    - _Requirements: 6.2, 6.3, 6.5, 6.7, 6.8_

- [ ] 5. Screens
  - [ ] 5.1 `components/ReconcileCard.tsx` and wire into `RowVerifier` and `ScanFlow` (pass `pageTotalSen`, show duplicate message).
    - _Requirements: 5.5, 7.1 to 7.7_
  - [ ] 5.2 `components/LedgerHome.tsx` and use it in `app/page.tsx`: owing list with total, "Laid to rest", empty state, unreadable state, Snap a page, Clear sample pages with confirm.
    - _Requirements: 8.1 to 8.7, 9.1, 9.6_

- [ ] 6. Checks
  - [ ] 6.1 `npm test`, `npm run lint`, `npm run build`. Confirm `lib/ledger.ts`, `lib/reconcile.ts`, `lib/money.ts` import nothing from React or Next and do not touch `window`.
    - _Requirements: 10.2, 10.3_
