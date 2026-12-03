# Requirements: reminders

## Introduction

For each customer the owner can open a page with the balance and history, press Remind, and get a polite draft message in Malay (default) or English. The owner can edit the draft, then opens WhatsApp through a `wa.me` link and presses send there. The app never sends anything itself.

This spec follows `.kiro/steering/privacy-and-copy.md`: the tone is a neighbour's, never threatening or shaming, and spooky words stay out of messages. It builds on `ledger-maths` (customers, balances, `formatRm`).

## Glossary

- **Customer_Page**: `app/customer/[id]/page.tsx`. The `id` is the URL-encoded Name_Key from `ledger-maths`.
- **Draft**: the reminder text proposed by `buildReminderText`, which the owner can edit.
- **Language**: `ms` (Malay, default) or `en` (English).
- **Reminder_Link**: a `https://wa.me/...` URL built by `buildWhatsAppLink`.
- **Phone_Digits**: a phone number reduced to digits in international form without `+` or leading zeros, as `wa.me` requires.
- **Formatted_Balance**: `formatRm(balanceSen)`, for example `RM 45.50`.

## Requirements

### Requirement 1: Customer page

**User story:** As a shop owner, I want to open one customer and see what they owe and what happened, so that I know the story before I ask.

#### Acceptance criteria

1. THE Customer_Page SHALL show the display name, the Balance in RM and whether the customer is laid to rest.
2. THE Customer_Page SHALL list the customer's rows (date, item, amount, Owed or Paid, a "Sample" mark for sample pages), newest saved page first, rows in page order within a page.
3. THE Customer_Page SHALL show the total debts and total payments that make up the Balance.
4. IF the id matches no customer, or the stored ledger cannot be read, THEN THE Customer_Page SHALL show a friendly message and a link home, and SHALL NOT show a reminder control.
5. THE Customer_Page SHALL link back to the home page and each control SHALL have a tap target of at least 44 px.
6. THE Customer_Page SHALL decode the id with a guarded `decodeURIComponent` that does not throw on malformed input.

### Requirement 2: Reminder draft

**User story:** As a shop owner, I want a kind message written for me, so that I can ask for money without awkwardness.

#### Acceptance criteria

1. THE `buildReminderText({ name, balanceSen, language })` function SHALL return the Malay Draft when `language` is `ms` or omitted, and the English Draft when `language` is `en`.
2. THE Malay Draft SHALL follow the steering shape: greeting with the name, a friendly note that it comes from the shop, the amount owed, a gentle request, and thanks.
3. THE English Draft SHALL follow the same shape in English.
4. FOR ANY name and any positive safe-integer balance, THE Draft SHALL contain the customer's name (trimmed) and the Formatted_Balance.
5. THE Draft SHALL NOT contain threats, deadlines, mention of shame or publicity, or the spooky words used in the interface (ghost, haunted, hantu, "laid to rest").
6. IF `balanceSen` is not a positive safe integer, THEN `buildReminderText` SHALL throw a `RangeError`.
7. THE Customer_Page SHALL show the Remind button only when the Balance is above 0.
8. WHEN the owner presses Remind, THE Customer_Page SHALL show a Malay Draft by default, a control to switch between Malay and English, and a text area holding the Draft.
9. WHEN the owner switches Language, THE Customer_Page SHALL replace the text area with the Draft in that Language and SHALL say that this replaces edits.

### Requirement 3: Owner can edit

#### Acceptance criteria

1. THE text area SHALL be editable, with a visible label, and the Reminder_Link SHALL always be built from the current text.
2. IF the text is empty or only spaces, THEN THE Customer_Page SHALL disable the open action and say why.

### Requirement 4: WhatsApp link

**User story:** As a shop owner, I want WhatsApp to open with the message ready, so that I only have to press send.

#### Acceptance criteria

1. THE `buildWhatsAppLink(text, phoneDigits?)` function SHALL return `https://wa.me/<phoneDigits>?text=<encoded>` when Phone_Digits are given and `https://wa.me/?text=<encoded>` when they are not.
2. THE `<encoded>` part SHALL contain only the characters `A-Z a-z 0-9 - _ . ~` and `%` followed by two hexadecimal digits. In particular `!`, `'`, `(`, `)`, `*`, spaces, newlines, `&`, `#`, `?` and non-ASCII characters SHALL be percent-encoded as UTF-8.
3. FOR ANY text, including text with lone surrogate code units, `buildWhatsAppLink` SHALL NOT throw, and `decodeURIComponent` of `<encoded>` SHALL give back the text (with lone surrogates replaced by U+FFFD).
4. FOR ANY text and optional valid Phone_Digits, THE link SHALL parse with `new URL`, have protocol `https:`, host `wa.me`, and `searchParams.get("text")` equal to the well-formed text.
5. THE `normalizePhone(raw)` function SHALL turn Malaysian local numbers (`012-345 6789`, `0123456789`) into `60123456789`, accept `+60 12-345 6789`, `0060123456789` and `60123456789`, and keep other `+` international numbers as digits.
6. IF the number does not have 8 to 15 digits after normalisation, THEN `normalizePhone` SHALL return null.
7. THE phone number field SHALL be optional. WHEN it is empty, THE open action SHALL use the link without a number, so the owner picks the chat in WhatsApp.
8. IF the field has text that `normalizePhone` rejects, THEN THE Customer_Page SHALL show a message and SHALL NOT open WhatsApp until the owner fixes or clears it.

### Requirement 5: The app never sends

#### Acceptance criteria

1. THE "Open WhatsApp" control SHALL be a plain link that the owner activates, opening the Reminder_Link in a new tab with `rel="noopener noreferrer"`.
2. THE App SHALL NOT call any messaging API, make any network request for a reminder, or open WhatsApp without the owner activating the control.
3. THE Customer_Page SHALL tell the owner that WhatsApp opens with the message ready and that they press send themselves.

### Requirement 6: Privacy

#### Acceptance criteria

1. THE reminder code SHALL NOT log, store or transmit the name, balance, phone number or text, other than through the `wa.me` URL the owner opens.
2. THE phone number SHALL NOT be written to storage.
3. THE Customer_Page SHALL NOT include analytics.

### Requirement 7: Tests

#### Acceptance criteria

1. THE test suite SHALL include a fast-check property that the Draft always contains the Formatted_Balance, for both Languages.
2. THE test suite SHALL include a fast-check property that the Reminder_Link is a valid `wa.me` URL with and without a phone number.
3. THE test suite SHALL include a fast-check property that the encoded text contains no unencoded characters (Requirement 4.2) and decodes back to the text.
4. THE test suite SHALL include examples for the steering sample message shape, `normalizePhone` cases, and the empty-phone link.
5. WHEN `npm test`, `npm run lint` and `npm run build` run, THEY SHALL pass.
