---
inclusion: always
---

# Structure

```
app/
  page.tsx                 home: ledger overview + "Snap a page" button
  scan/page.tsx            capture -> read -> verify flow
  customer/[id]/page.tsx   one customer's history + reminder
  api/read-page/route.ts   server route calling the vision model
lib/
  money.ts                 parse/format RM amounts as integer sen
  ledger.ts                pure ledger maths (balances, apply confirmed rows)
  reconcile.ts             compare page total with confirmed sum
  reminder.ts              build reminder text + wa.me link
  storage.ts               localStorage wrapper
  schema.ts                zod schemas for model output and stored data
components/                UI pieces (RowVerifier, HauntedCell, BalanceCard...)
public/samples/            demo-mode sample page images + stored readings (JSON)
eval/                      measured-study script, ground truth CSVs, results
tests/                     unit + property-based tests
```

- Business logic lives in `lib/` as pure functions; components stay thin.
- Each spec under `.kiro/specs/` maps to one area: `page-reader`, `ledger-maths`, `reminders`.
