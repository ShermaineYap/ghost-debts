# Design: silent-misreads

## Root cause

`isHaunted(confidence)` is the only signal, and the model's confidence is not calibrated: it sits at 0.9 to 0.95 for almost every cell. Independent signals are added, still with one model call per page.

## Modules

```
lib/quality.ts   rgbaToGray, scoreQuality(gray, w, h) -> PageQuality   (pure)
lib/haunt.ts     hauntReasons(row, quality) -> { name, amount }, reasonLabel, isCellHaunted; hauntedCells/canSave take quality
lib/schema.ts    rowSchema gains optional rawAmount, rawName; liveReadingSchema requires them
lib/reader.ts    prompt + response schema ask for rawAmount, rawName
lib/readRoute.ts validates with liveReadingSchema
lib/clientRead.ts resizeImage also returns the page quality from the canvas; readLive validates with liveReadingSchema
lib/verifyState.ts state carries quality
components/      HauntedCell shows reasons; RowVerifier shows the poor-photo notice
eval/score.ts, eval/run-eval.ts  hauntReasons with quality from jpeg-js; EVAL_ENDPOINT
```

## Quality score

`scoreQuality(gray, width, height)`:
- sharpness: variance of the 4-neighbour Laplacian over interior pixels. Poor below `MIN_SHARPNESS`.
- contrast: 99th minus 1st percentile of gray level (256-bin histogram). Poor below `MIN_CONTRAST`.
- resolution: `max(width, height)`. Poor below `MIN_LONG_SIDE`.
- Invalid input (length mismatch, side under 3 px) is poor with reason `blurry`.
- Returns `{ sharpness, contrast, longSide, poor, reasons }`, `reasons` a subset of `blurry | low_contrast | low_resolution`, non-empty when `poor`.

Thresholds are set from the synthetic study set (measured with `jpeg-js`): see the table in tasks 1.3. Laplacian variance is also raised by sensor noise, so on the study set it separates the hard pages poorly; contrast and resolution carry most of the separation. Thresholds are round numbers, not fitted to individual pages, and need re-checking on real photos.

Client: after `drawImage` onto the resized canvas, `getImageData` -> `rgbaToGray` -> `scoreQuality`. If it throws, quality is `null` (unknown), not poor.

## hauntReasons

```ts
type HauntReason = "blurry_photo" | "low_contrast" | "low_resolution" | "low_confidence" | "amount_unclear" | "amount_mismatch" | "name_unclear";
hauntReasons(row, quality: PageQuality | null): { name: HauntReason[]; amount: HauntReason[] }
```

Order is fixed: page-quality reasons, then raw-text reasons, then `low_confidence`. Raw checks apply only when the raw string is present (`undefined` means a stored or demo reading). `rawAmount`: empty or containing `?` gives `amount_unclear`; `parseRm` null gives `amount_unclear`; a parsed value different from `amountSen` gives `amount_mismatch`. `rawName`: empty or containing `?` gives `name_unclear`. A poor page adds its page reasons to both cells.

`isCellHaunted = reasons.length > 0`. `hauntedCells(rows, quality = null)` and `canSave(rows, resolved, quality = null)` are built on it, so the verify state, save guard and eval share one rule.

## Decisions

| Decision | Choice | Reason |
|---|---|---|
| Missing raw text | Lenient in `readingSchema` (demo, tests), required in `liveReadingSchema` (route, client, eval) | Demo samples have no raw text; a live read without it must fail loudly rather than skip the check. |
| Name vs `rawName` | Only empty or `?` haunts | The request lists those; comparing strings would flag case and spacing differences. |
| Eval quality | `jpeg-js` (dev dependency) decodes in Node | Same `scoreQuality`; not shipped to the client. |
| Eval endpoint | `EVAL_ENDPOINT` env var, POST the JPEG, validate with `liveReadingSchema` | Reads through the deployed route and its model chain; no key locally. |
