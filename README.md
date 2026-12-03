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
6. Accuracy study (needs the key and pages in `eval/pages/`): `npm run eval`, see `eval/README.md`

## How Kiro was used
- **Steering** (`.kiro/steering/`): four always-on files for product, tech, structure, and privacy and copy. They kept every change on the same stack, the integer-sen rule, the kind tone of reminders and the "never silently wrong" promise.
- **Three specs** (`.kiro/specs/`): `page-reader`, `ledger-maths` and `reminders`, each with requirements, design and a task list that was ticked off as the code landed.
- **Property tests** (fast-check, run by `npm test`): amount parsing round trips, the haunt threshold and save gate, image sizing, ledger balances and reconcile. They are written from the acceptance criteria in the specs.
- **Hooks** (`.kiro/hooks/`): `test-after-task.json` runs `npm test` after each spec task and reports failures. `run-eval.json` is a manual hook that runs `npm run eval` and rewrites `eval/results.md`.
- **Custom agent** (`.kiro/agents/accuracy-auditor.md`): can only read `eval/` and `lib/`, loads the steering files, and reports which fields the reader gets wrong most and any wrong cell that was not flagged haunted.

## Privacy
Ledger data stays in your browser. The page photo is sent once to the vision model to be read and is not stored.

## Licence
MIT
