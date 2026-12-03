# Ghost Debts

Snap a page of a handwritten shop credit notebook (buku 555) and get a verified digital ledger, per-customer balances and a polite WhatsApp reminder. Uncertain readings "haunt" the page until the owner confirms them.

Built for Kiroween 2026 (Resurrection category) with Kiro. See `/.kiro` for steering, specs and hooks.

**Live demo:** [[live URL]] (press "Try a sample page"; no key needed)

## Run locally
1. Node 20+.
2. `npm install`
3. Copy `.env.example` to `.env.local` and set `GEMINI_API_KEY`.
4. `npm run dev`, then open http://localhost:3000
5. Tests: `npm test`

## Privacy
Ledger data stays in your browser. The page photo is sent once to the vision model to be read and is not stored.

## Licence
MIT
