# Design: page-reader

## Overview

Flow: Capture -> (resize) -> Read -> Verify -> Save.

```
Capture_Screen (app/scan/page.tsx)
  |-- live: resizeImage() -> POST /api/read-page -> zod parse -> Verify
  |-- demo: fetch /samples/*.json + image -> zod parse -> Verify
Verify (components/RowVerifier, HauntedCell)
  state: rows (editable copy), resolved set, deleted set
  Save -> saveConfirmedPage() -> lib/storage.ts -> localStorage
```

The Read_Route is the only server code. All state lives in the browser. The route is stateless and logs nothing.

## Decisions

| Decision | Choice | Reason |
|---|---|---|
| Model | `gemini-3.8-flash` via `@google/genai` 3.7, name held in one constant `READER_MODEL`. | Steering asks for a Flash model. One constant makes it easy to change. |
| Structured output | `responseMimeType: "application/json"` plus `responseSchema`, then zod parse. | The model schema nudges the output. Zod is the real gate (steering). |
| Request body | Raw image bytes (`Content-Type: image/jpeg`) rather than multipart. | Fewer parsing paths, easy size check from `request.arrayBuffer()`. |
| Confidence naming | `nameConfidence`, `amountConfidence` | Two flat fields match the request wording. |
| Resolved tracking | Set of keys `"<rowId>:name"` and `"<rowId>:amount"`. Row ids are assigned on the client after validation. | Keeps the model output schema free of ids. |
| Editing a cell | An edited cell is resolved by the edit itself. Edited values keep the original confidence in state but are not saved. | Owner correction is the confirmation. |
| Save format | `{ id, date, customerName, item, amountSen, isPayment }` per row, plus `pageId`, `savedAt`. No confidence, no image. | Meets privacy steering and R10.8. |
| Sample image | An SVG drawn to look like a notebook page, in `public/samples/sample-page-1.svg`. | No real customer data. May be replaced by a photo of a hand-written synthetic page later without code changes. |
| Daily limit | 10 per local day, stored as `{ date: "YYYY-MM-DD", count }`. | Simple, client-side only. A determined user can bypass it, which is accepted for the MVP. A server-side limit is out of scope. |

## Files

```
app/api/read-page/route.ts      thin POST wrapper (route files may only export handlers and config)
lib/readRoute.ts                handleReadPage(request, deps): the route logic, testable
app/scan/page.tsx               scan flow container (client component)
components/CaptureStep.tsx      file inputs, privacy notice, sample button
components/RowVerifier.tsx      list of rows, counts, Save
components/HauntedCell.tsx      one cell with Confirm / Edit
lib/schema.ts                   zod: readingSchema, row type, storedRow schema
lib/haunt.ts                    HAUNT_THRESHOLD, isHaunted, cellKey, unresolvedCells, canSave
lib/image.ts                    targetSize(w,h), resizeImage(file) (canvas)
lib/reader.ts                   buildPrompt, modelResponseSchema, readPage(bytes, client)
lib/money.ts                    parseRm(string) -> sen | null, formatRm(sen)
lib/ledger.ts                   saveConfirmedPage(rows, resolved) guard + build stored rows
lib/storage.ts                  get/set wrappers with try/catch, daily counter, notice flag
public/samples/sample-page-1.svg
public/samples/sample-page-1.json
tests/*.test.ts
vitest.config.ts
```

`lib/money.ts`, `lib/ledger.ts` and `lib/storage.ts` are shared with the other specs. This spec adds only what it needs: `parseRm`, `formatRm`, `saveConfirmedPage` and the storage keys for pages, notice and daily count.

## Components and interfaces

### Schema (`lib/schema.ts`)

```ts
export const rowSchema = z.object({
  date: z.string().nullable(),
  customerName: z.string().trim().min(1),
  item: z.string().nullable(),
  amountSen: z.number().int().safe().nonnegative(),
  isPayment: z.boolean(),
  nameConfidence: z.number().min(0).max(1),
  amountConfidence: z.number().min(0).max(1),
});
export const readingSchema = z.object({
  rows: z.array(rowSchema),
  pageTotalSen: z.number().int().safe().nonnegative().nullable(),
});
```

`z.number()` already rejects `NaN`. Zod 4 `.int()` rejects non-integers. The implementation should check the installed zod version.

### Haunt logic (`lib/haunt.ts`)

```ts
export const HAUNT_THRESHOLD = 0.8;
export const isHaunted = (c: number) => c < HAUNT_THRESHOLD;
export type CellKey = `${string}:name` | `${string}:amount`;
export function hauntedCells(rows: VerifyRow[]): CellKey[];
export function canSave(rows: VerifyRow[], resolved: ReadonlySet<CellKey>): boolean;
```

`VerifyRow` is a validated row plus a client `id`. Deleted rows are removed from `rows` before calling these functions.

### Save guard (`lib/ledger.ts`)

```ts
export function saveConfirmedPage(rows, resolved, store): { ok: true; saved: number } | { ok: false; reason: "unresolved" | "storage" }
```

It calls `canSave` first and returns `unresolved` without touching storage. It maps rows to the stored shape, then writes once (a single `setItem` of the updated pages array) so a failed write leaves no partial data.

### Resize (`lib/image.ts`)

`targetSize(w, h, max = 1600)`: `scale = min(1, max / max(w, h))`, `w' = max(1, round(w * scale))`, `h'` likewise. The long side is exactly `max` when scaled, so the bound holds. Aspect error is bounded by rounding, below 1 px on the shorter side for sources up to realistic phone sizes. The property test restricts sources to 1..20000 px.

`resizeImage(file)` decodes with `createImageBitmap`, draws on a canvas, and calls `toBlob("image/jpeg", 0.85)`. Rejects on decode failure.

### Read route (`app/api/read-page/route.ts`)

1. If no key, 503 `reader_unavailable`.
2. Check `content-type` is `image/jpeg`, else 400 `bad_request`. Read bytes. Empty gives 400. Over 5 MB gives 413 `too_large`.
3. Call `readPage(bytes, client)` with an `AbortSignal.timeout(30_000)`.
4. Parse text as JSON, then `readingSchema.safeParse`. Failure gives 502 `bad_reading`. A thrown call gives 502 `reader_failed`.
5. Return 200 with the parsed Reading.

No `console.*` calls and no caching: the route sets `Cache-Control: no-store`. The Gemini client is created per request inside a factory that tests can replace.

### Prompt

Describes: a photo of one page of a handwritten Malaysian shop credit notebook; names and items may be Malay, English or Chinese; return one row per line; amounts in ringgit converted to integer sen; `isPayment` true for lines recording a payment; confidence for the name and for the amount, lower when the handwriting is unclear; do not guess a total, return `pageTotalSen` only if a total is written, else null.

### Verify UI

Each row is a card on a 390 px screen, with the name and amount cells stacked. A haunted cell shows a ghost icon, the word "Haunted", an outline, and the buttons Confirm and Edit (min 44 px). A resolved cell shows a check and the word "Confirmed". A sticky footer shows "N cells left to check" and Save. Save is disabled while N > 0, with `aria-disabled` and an explanation text.

### Demo mode

`loadSample()` fetches `/samples/sample-page-1.json`, parses it with `readingSchema`, and returns it along with the image URL. The page marks the session `isSample` and shows a banner "Sample page, made-up names". Saving a sample page is allowed to go to the ledger in the browser so judges can see balances, but the saved page carries `isSample: true` so it can be cleared. (Clearing UI belongs to the `ledger-maths` spec.)

### Sample data

At least 8 rows, invented names such as Kak Lina, Pak Hamid, Auntie Mei, Abang Roslan. Mix of high confidence (0.9 and over) and at least 3 haunted cells: for example one name at 0.55, one amount at 0.62, one amount at 0.74. At least one payment row. `pageTotalSen` set to a value that matches the sum of owed rows minus payments except that one reading is deliberately wrong, so the later reconcile spec can show a mismatch. Row amounts are written so that the total is checkable by hand.

## Error handling

| Case | Route response | Client message |
|---|---|---|
| No key | 503 reader_unavailable | "The reader is not available right now. You can try a sample page." |
| Bad type or empty | 400 | "That photo could not be used. Try another." |
| Too large | 413 | "That photo is over 5 MB." |
| Model error or timeout | 502 reader_failed | "The reader had a problem. Try again." |
| Bad output | 502 bad_reading | "The reader gave an answer we could not trust. Try again." |
| Network failure | n/a | Same as reader_failed |
| localStorage failure | n/a | "Nothing was saved." |

## Testing strategy

- Property tests (fast-check): `isHaunted`, `canSave`, `targetSize`, schema, `parseRm`/`formatRm` round trip, and a save-guard property: for any rows and resolved set where `canSave` is false, storage is unchanged after `saveConfirmedPage`.
- Unit tests: route with a mocked client; sample JSON validity and R11.5; storage wrapper with a throwing `localStorage`; daily counter rollover with a fake date.
- Component checks are manual plus one smoke render test only if the test tooling is already present. No component test dependencies are added in this spec.
- No test calls the network. Gemini is injected.

## Out of scope

Reconciling the page total, balances, reminders, server-side rate limits, Chinese-character accuracy, and the eval study.
