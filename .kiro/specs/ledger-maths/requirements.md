# Requirements: ledger-maths

## Introduction

Saved pages become a living ledger: one balance per customer, a way to refuse the same page twice, and a check that the confirmed rows add up to the total written on the page. All maths is pure code in `lib/ledger.ts`, `lib/reconcile.ts` and `lib/money.ts`, over integer sen. Each rule below has a fast-check correctness property.

This spec builds on `page-reader` (schema, haunt gate, `saveConfirmedPage`, storage). It adds the ledger home screen, the clear-sample action and the reconcile result on the verify screen. The customer page and reminders belong to the `reminders` spec.

## Glossary

- **App**, **Sen**, **Ledger**, **Verify_Screen**, **Confirmed_Row**: as in `page-reader`.
- **Page**: one saved `StoredPage` (`pageId`, `savedAt`, `isSample`, `rows`).
- **Debt_Row**: a stored row with `isPayment` false. **Payment_Row**: a stored row with `isPayment` true.
- **Name_Key**: the customer name after Unicode NFKC normalisation, lower-casing and removal of all whitespace. Two names are the same customer when their Name_Keys are equal.
- **Customer**: the set of rows across all Pages that share one Name_Key. Its **display name** is the trimmed name from its earliest row.
- **Balance**: for one Customer, the sum of its Debt_Row amounts minus the sum of its Payment_Row amounts. It can be negative (overpaid).
- **Settled**: a Customer whose Balance is 0 or less. The interface says such a customer is "laid to rest".
- **Page_Total**: the optional `pageTotalSen` written on the notebook page.
- **Net_Sum**: for a set of rows, the sum of Debt_Row amounts minus the sum of Payment_Row amounts.
- **Reconcile_Result**: the output of `reconcile(rows, pageTotalSen)`.
- **Likely_Row**: the row that Reconcile_Result points at as the probable cause of a mismatch.
- **Page_Fingerprint**: a string computed from a page's rows that does not depend on row ids, row order, letter case or spaces in names.

## Requirements

### Requirement 1: Customer matching

**User story:** As a shop owner, I want "kak lina", "Kak  Lina" and "KAKLINA" to be one customer, so that handwriting variations do not split a balance.

#### Acceptance criteria

1. THE `nameKey(name)` function SHALL return the name after NFKC normalisation, lower-casing and removal of all whitespace characters.
2. FOR ANY name, `nameKey(nameKey(name))` SHALL equal `nameKey(name)`.
3. FOR ANY name and any variation of it that differs only in letter case and whitespace, THE `nameKey` of both SHALL be equal.
4. WHEN Pages are grouped into Customers, THE `customers(pages)` function SHALL put rows with equal Name_Keys in one Customer and rows with different Name_Keys in different Customers.

### Requirement 2: Balance

**User story:** As a shop owner, I want each customer's balance to be exactly what they owe, so that I can trust it when I ask for money.

#### Acceptance criteria

1. THE `balanceOf(pages, key)` function SHALL return the sum of the amounts of Debt_Rows of that Customer minus the sum of the amounts of Payment_Rows of that Customer, in integer sen.
2. **Property 1:** FOR ANY list of Pages and any Customer in it, `balanceOf` SHALL equal the independently computed sum of that Customer's debts minus the sum of that Customer's payments, and the Balance reported by `customers(pages)` SHALL equal `balanceOf`.
3. THE sum of all Customer Balances SHALL equal the Net_Sum of all rows of all Pages.
4. THE ledger maths SHALL use only integer arithmetic on sen. No function in `lib/ledger.ts` or `lib/reconcile.ts` SHALL use floating-point division or rounding.
5. WHEN a Customer's Balance is 0 or less, THE Customer SHALL be Settled.

### Requirement 3: Applying a confirmed page

**User story:** As a shop owner, I want saving a page to change only the customers on that page, so that one scan can never disturb someone else's balance.

#### Acceptance criteria

1. THE `applyPage(pages, page)` function SHALL return a new list with the page appended, and SHALL NOT modify its inputs.
2. **Property 2:** FOR ANY list of Pages and any new Page, THE Balance of every Customer whose Name_Key does not appear in the new Page SHALL be the same before and after `applyPage`.
3. FOR ANY list of Pages and any new Page, THE Balance of each Customer that appears in the new Page SHALL change by exactly that Customer's Net_Sum within the new Page.
4. THE set of Customers after `applyPage` SHALL be the union of the earlier Customers and those in the new Page.

### Requirement 4: Handwritten amounts

**User story:** As a shop owner, I want to type or read amounts the way I write them in the notebook, so that I do not have to fix every figure.

#### Acceptance criteria

1. THE `parseRm(text)` function SHALL accept, with optional surrounding spaces and an optional `RM` prefix in any letter case with optional space after it, these forms: whole ringgit (`3`), decimals with one or two digits (`12.5`, `12.50`), ringgit-dash-sen (`12-50`, `12-5`), and ringgit followed by a dash or slash-dash (`35-`, `35/-`) meaning no sen.
2. THE `parseRm` function SHALL treat `12-5` and `12.5` identically, as RM 12.50.
3. THE `parseRm` function SHALL also accept en-dash and em-dash in place of a hyphen.
4. IF the text is not one of the accepted forms, or is negative, or has more than two sen digits, or does not fit a safe integer number of sen, THEN `parseRm` SHALL return null.
5. **Property 3:** FOR ANY non-negative safe integer `n`, `parseRm(formatRm(n))` SHALL equal `n`.
6. FOR ANY non-negative amount below 10^12 sen and each handwritten style that can express it (`RM12.50`, `12.5` when sen is a multiple of 10, `12-50`, `35-` when sen is 0, `RM 3` when sen is 0), `parseRm` SHALL return that amount.
7. FOR ANY string, `parseRm` SHALL return null or a non-negative safe integer.

### Requirement 5: Same page twice

**User story:** As a shop owner, I want the app to stop me saving a page I already saved, so that balances are not doubled by accident.

#### Acceptance criteria

1. THE `pageFingerprint(rows)` function SHALL depend only on each row's date, Name_Key, item, amount and type, and SHALL NOT depend on row ids, row order, letter case or spaces in names.
2. THE `isDuplicatePage(pages, rows)` function SHALL return true when any saved Page has the same Page_Fingerprint as the given rows.
3. **Property 4:** FOR ANY non-empty list of confirmed rows, saving it twice through `saveConfirmedPage` SHALL succeed the first time and be refused with reason `duplicate` the second time, and the stored Pages SHALL be unchanged by the second attempt, even when the second attempt has different row ids, a different row order, or different case and spacing in names.
4. FOR ANY two row lists whose Page_Fingerprints differ, saving both SHALL succeed.
5. IF `saveConfirmedPage` refuses a duplicate, THEN THE Verify_Screen SHALL show a message that this page is already in the ledger and that nothing was saved, and SHALL keep the screen state.
6. WHEN the owner clears sample pages, THE sample page SHALL be savable again.

### Requirement 6: Reconcile

**User story:** As a shop owner, I want to be told when the rows I confirmed do not add up to the total I wrote at the bottom of the page, and which row to look at.

#### Acceptance criteria

1. THE `reconcile(rows, pageTotalSen)` function SHALL return status `no-total` when `pageTotalSen` is null.
2. **Property 5:** WHEN `pageTotalSen` is not null, THE `reconcile` function SHALL return status `mismatch` if and only if the Net_Sum of `rows` differs from `pageTotalSen`, and status `match` otherwise.
3. WHEN the status is `mismatch`, THE result SHALL include `netSen`, `totalSen` and `differenceSen` equal to `totalSen` minus `netSen`, a non-zero integer.
4. WHEN the status is `mismatch` and `rows` is not empty, THE result SHALL include a Likely_Row that is one of the given rows.
5. FOR ANY mismatch where some row's amount could be changed to make the page reconcile, THE Likely_Row SHALL carry a fix, either "set this row's amount to X" or "this row's type is flipped", and applying that fix SHALL make `reconcile` return `match`.
6. THE Likely_Row choice SHALL prefer, in this order: a row that appears to be extra (its amount equals the whole difference); a row whose debt/payment type looks flipped (twice its amount equals the whole difference); a row whose corrected amount differs from the read amount by one digit; any other row whose corrected amount is not negative; and finally the row with the lowest amount confidence with no fix. Ties SHALL go to the lower `amountConfidence` and then the earlier row.
7. FOR ANY consistent set of rows (Page_Total equal to the Net_Sum) in which one row's amount is then altered, THE `reconcile` function SHALL return a mismatch with a Likely_Row whose fix makes the page reconcile.
8. THE `reconcile` function SHALL give the same result for the same input and SHALL NOT modify its input.

### Requirement 7: Reconcile on the verify screen

**User story:** As a shop owner, I want to see the reconcile result before I save, so that I can fix a wrong figure first.

#### Acceptance criteria

1. THE Verify_Screen SHALL show the Reconcile_Result for the current non-deleted rows and current (possibly corrected) values, before the Save action.
2. WHEN the status is `match`, THE Verify_Screen SHALL say that the rows add up to the written total and show the total.
3. WHEN the status is `no-total`, THE Verify_Screen SHALL say that no total was written on the page.
4. WHEN the status is `mismatch`, THE Verify_Screen SHALL show the written total, the sum of the rows and the difference in RM, say which row to check first, and describe the fix in words.
5. THE Verify_Screen SHALL NOT disable Save because of a mismatch, because the owner may know the written total is wrong.
6. THE Verify_Screen SHALL recompute the result after every edit, confirm or delete.
7. THE result SHALL NOT rely on colour alone: it SHALL carry a text label and an icon.

### Requirement 8: Ledger home

**User story:** As a shop owner, I want to see who owes me and how much, so that I know whom to remind.

#### Acceptance criteria

1. THE home page SHALL list every Customer with a Balance above 0, from the largest Balance to the smallest, showing display name and Balance in RM. Ties SHALL be ordered by display name.
2. THE home page SHALL list Settled Customers in a separate group, after the owing Customers, headed "Laid to rest". A Customer with a negative Balance SHALL show the amount paid in advance.
3. EACH Customer entry SHALL link to `/customer/<id>` where the id is the URL-encoded Name_Key, with a tap target of at least 44 px.
4. THE home page SHALL show the total still owed (sum of Balances above 0).
5. WHEN there are no saved Pages, THE home page SHALL show an empty state that points at "Snap a page" and the sample page.
6. THE home page SHALL keep the "Snap a page" button.
7. THE home page SHALL read the Ledger only from `lib/storage.ts`, and WHEN the stored data cannot be read, SHALL say so and SHALL NOT show an empty ledger as if nothing were saved.
8. THE `sortCustomers` function SHALL return owing Customers before Settled ones, with owing ones in non-increasing Balance order.

### Requirement 9: Clear sample pages

**User story:** As a judge or tester, I want to remove the made-up pages, so that my own ledger is not mixed with demo data.

#### Acceptance criteria

1. WHEN the ledger contains at least one Page with `isSample` true, THE home page SHALL offer "Clear sample pages".
2. WHEN the owner activates it and confirms, THE App SHALL remove every Page with `isSample` true and keep every other Page unchanged, in the same order, with a single write.
3. IF the write fails, THEN THE App SHALL say that nothing was cleared and keep the stored data unchanged.
4. IF the stored data cannot be read, THEN THE clear action SHALL NOT write.
5. FOR ANY list of Pages, `withoutSamples(pages)` SHALL contain exactly the Pages with `isSample` false, in the original order.
6. WHEN the owner activates it and cancels, THE App SHALL change nothing.

### Requirement 10: Tests and purity

#### Acceptance criteria

1. THE properties in Requirements 1 to 6 SHALL each be a fast-check property in `tests/`.
2. THE modules `lib/ledger.ts`, `lib/reconcile.ts` and `lib/money.ts` SHALL NOT import React, Next or touch `window`.
3. WHEN `npm test`, `npm run lint` and `npm run build` run, THEY SHALL pass.
