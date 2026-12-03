---
inclusion: always
---

# Product: Ghost Debts

## One-liner
Photograph a page of a handwritten shop credit notebook (buku 555 / buku tiga lima) and get a verified digital ledger, per-customer balances and a polite WhatsApp reminder the owner sends themselves.

## Hackathon
Kiroween 2026, category **Resurrection**: a paper ledger brought back to life as a living digital one. Deadline Fri 4 Dec 2026, 2:00 pm PT. Scope must fit about 30 hours of build time.

## User
Owner of a small Malaysian sundry shop (kedai runcit) or stall who sells on credit, uses WhatsApp daily on an Android phone, and will not type every entry into an app. Reads Malay and English; handwriting mixes Malay, English and sometimes Chinese names.

## Core promise
Nothing enters the ledger unless the owner has confirmed it. The reader may be wrong; it must never be silently wrong.

## Must have (MVP)
1. **Snap**: take or upload a photo of one ledger page.
2. **Read**: a vision model returns rows (date, customer name, item, amount in RM, paid or not) with a confidence value per cell.
3. **Verify**: every row shown beside its reading; low-confidence cells are marked as "haunted" and must be confirmed or corrected before the page can be saved.
4. **Reconcile**: if the page has a written total, compare it with the sum of confirmed amounts and point at the mismatch.
5. **Ledger**: per-customer balance (debts minus payments) and history.
6. **Remind**: draft a polite reminder in Malay or English and open it in WhatsApp with a wa.me link. The owner presses send. The app never sends anything itself.
7. **Demo mode**: judges can run the whole flow on bundled sample pages with no login and no model call.

## Out of scope
Accounts, servers storing ledgers, payments, multi-shop, sending messages automatically, Chinese-character recognition guarantees.

## Tone and theme
Spooky but kind: debts are "ghosts" that haunt the owner until settled; uncertain cells "haunt" the page until confirmed. Reminder messages are always respectful and never threatening or shaming. No jump scares, no gore.
