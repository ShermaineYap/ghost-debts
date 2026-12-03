# Implementation plan: reminders

Depends on `ledger-maths` tasks 1 to 2. Commit after each numbered group. Run `npm test` before each commit.

- [x] 1. Reminder builder
  - [x] 1.1 `lib/reminder.ts`: `buildReminderText` (ms default, en), `normalizePhone`, `encodeWaText`, `buildWhatsAppLink`.
    - _Requirements: 2.1 to 2.6, 4.1 to 4.6_
  - [x] 1.2 Property tests: text contains formatted balance and name; link is a valid `wa.me` URL with and without phone; encoded part has no unencoded characters and decodes back. Example tests for draft shape, forbidden words, phone table, empty-phone link, `RangeError`.
    - _Requirements: 7.1 to 7.4_

- [x] 2. Customer page
  - [x] 2.1 `app/customer/[id]/page.tsx` and `components/CustomerView.tsx`: balance, totals, history, not-found and unreadable states, guarded id decode.
    - _Requirements: 1.1 to 1.6_
  - [x] 2.2 `components/RemindPanel.tsx`: Remind button (balance above 0 only), language switch with edit-replacement warning, editable text area, optional phone, Open WhatsApp link, disabled reasons, "you press send" copy.
    - _Requirements: 2.7 to 2.9, 3.1, 3.2, 4.7, 4.8, 5.1 to 5.3, 6.1 to 6.3_

- [ ] 3. Checks
  - [ ] 3.1 `npm test`, `npm run lint`, `npm run build`. Grep `lib/reminder.ts` and the reminder components for `console.`, `fetch(`, `localStorage` and `window.open`.
    - _Requirements: 5.2, 6.1, 6.2, 7.5_
  - [ ] 3.2 Update `README.md` only if the run steps changed (they have not). Push.
