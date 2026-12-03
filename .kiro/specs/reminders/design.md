# Design: reminders

## Overview

```
app/customer/[id]/page.tsx        thin server page, renders <CustomerView/> inside Suspense
components/CustomerView.tsx       client: reads ledger, balance card, history, <RemindPanel/>
components/RemindPanel.tsx        client: language switch, editable draft, phone, Open WhatsApp link
lib/reminder.ts                   buildReminderText, normalizePhone, buildWhatsAppLink, openLink helpers (pure)
lib/ledger.ts (from ledger-maths) customers, nameKey, isSettled
```

The app builds a URL. The owner taps a normal link; WhatsApp does the rest. No network call is made by the app.

## Decisions

| Decision | Choice | Reason |
|---|---|---|
| Amount format in text | `formatRm` output, `RM 45.50` | One formatter for the whole app, and the property "text contains the formatted balance" is exact. The steering example writes `RM45.50`; the space is the only difference. |
| Wording | Neutral: "Baki hutang di kedai kami setakat ini ialah RM 45.50" | The steering example says "akak", which fits only some names. Neutral wording is polite for any name. The owner edits the draft anyway. |
| Shop name | Not in the draft. "dari kedai kami" / "from our shop". | The app stores no shop profile. Adding one is out of scope. |
| Encoding | `encodeURIComponent` after replacing lone surrogates with U+FFFD (regex; `toWellFormed` is missing on older Android WebViews), then percent-encode `! ' ( ) *` too | `encodeURIComponent` leaves those five unescaped and throws on lone surrogates. Requirement 4.2 and 4.3 ask for neither. |
| Phone | Optional, typed per reminder, not stored. Malaysia (`60`) assumed for numbers starting `0`. | Privacy. No contact data model. |
| Open action | An `<a href target="_blank" rel="noopener noreferrer">` | Plain navigation by the owner; no script opens it. Disabled state is a `<span aria-disabled>` styled as a button, not a link. |
| Page route | `app/customer/[id]/page.tsx` renders a client component that uses `useParams`. | The project sets `cacheComponents`; the data lives in localStorage, so there is nothing for the server to render. |
| Language switch | Replaces the text with a fresh draft and warns that edits are replaced. | Simple; avoids merging edited text across languages. |

## Interfaces

```ts
export type Language = "ms" | "en";
export function buildReminderText(input: { name: string; balanceSen: number; language?: Language }): string;
export function normalizePhone(raw: string): string | null;
export function buildWhatsAppLink(text: string, phoneDigits?: string | null): string;
export function encodeWaText(text: string): string;
```

### Draft text

Malay (default):

> Salam {name}, ini peringatan mesra dari kedai kami. Baki hutang di kedai kami setakat ini ialah {RM}. Bila senang nanti, boleh jelaskan ya. Terima kasih!

English:

> Hi {name}, this is a friendly reminder from our shop. Your balance with us so far is {RM}. Whenever it is convenient, could you settle it? Thank you!

`name` is the display name trimmed, inserted verbatim (no HTML context, it is plain text).

### normalizePhone

1. Trim. Note whether it starts with `+`. Keep digits only.
2. If it started with `+`: digits as is.
3. Else if digits start with `00`: drop `00`.
4. Else if digits start with `0`: `60` + digits without the leading `0`.
5. Else digits as is (assumed to include a country code, such as `60...`).
6. Return null unless the result is 8 to 15 digits and does not start with `0`.

### buildWhatsAppLink

`https://wa.me/${phone}?text=${encodeWaText(text)}` or `https://wa.me/?text=...`. A `phoneDigits` that is not 8 to 15 digits is ignored (treated as absent), so the function can never produce a malformed host path. The UI validates with `normalizePhone` first and shows the message.

### UI

`CustomerView` reads the pages string via `useSyncExternalStore` like `LedgerHome`, finds the customer by decoded id, and shows the balance card, a totals line (debts, payments) and a history list. `RemindPanel` is mounted when the owner presses Remind. State: `language`, `text`, `phone`. Open action disabled when text is blank or the phone is invalid. Copy tells the owner that WhatsApp opens with the message ready and that they press send.

## Error handling

| Case | Behaviour |
|---|---|
| Unknown id or unreadable ledger | Message and link home; no Remind control. |
| Malformed percent-encoding in id | Guarded decode returns the raw id; lookup fails; "not found" state. |
| Balance 0 or negative | No Remind button; says the customer is laid to rest. |
| Invalid phone | Inline message; Open action disabled. |
| Blank text | Open action disabled with a reason. |

## Testing strategy

`tests/reminder.test.ts`:

- Property: for any non-blank name, any positive safe-integer balance and both languages, the text contains `formatRm(balance)` and the trimmed name.
- Property: for any text (fast-check `string({ unit: "binary" })` to include lone surrogates) and optional valid phone, the link parses with `new URL`, is `https://wa.me`, the pathname is `/<digits>` or `/`, and `searchParams.get("text")` equals `text.toWellFormed()`.
- Property: the encoded part matches `^(?:[A-Za-z0-9\-_.~]|%[0-9A-F]{2})*$`.
- Examples: both draft shapes, forbidden words absent, `normalizePhone` table, no-phone link, `RangeError` for non-positive balance.

UI checked with `next build`, `eslint` and a jsdom-free manual read-through. No component test dependencies are added.

## Out of scope

Sending, scheduling, reminder history, per-customer phone storage, shop profile, other languages, WhatsApp Business API.
