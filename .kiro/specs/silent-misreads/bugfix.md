# Bugfix: silent-misreads

## Summary

The product promise (steering, `product.md`) is that the reader may be wrong but never silently wrong. On the degraded study pages the live reader breaks that promise. Only 3 of 40 wrong name and amount cells were haunted, because Gemini reports about 0.9 to 0.95 confidence for nearly every cell, right or wrong.

Source: `eval/study/README.md` and `eval/study/live-results-hard-before.json` (hard set, 9 of 10 pages read, 79 rows): 58% of amounts exact, 91% of names right, flag capture rate 3/40 (7.5%).

## Current behaviour (defect)

1.1 A cell is haunted only when the model's own confidence is below 0.8 (`lib/haunt.ts`).
1.2 A blurred, dim or low-resolution photo is read and shown with no warning.
1.3 The reader returns only the interpreted value, so nothing can show that the model's own reading of the ink disagrees with what it reported.

## Expected behaviour

Terms: **Page_Quality** (sharpness, contrast, long side of the resized photo, and a poor/not-poor verdict), **Raw_Text** (`rawAmount` and `rawName`: the amount and name exactly as written), **Haunt_Reasons** (the reasons a cell is haunted).

2.1 WHEN the owner chooses a photo, THE App SHALL compute Page_Quality from the grayscale pixels of the canvas after the resize, on the device, without a second model call.
2.2 THE Quality_Scorer SHALL be a pure function of a grayscale pixel array and its width and height.
2.3 IF sharpness (variance of the Laplacian), contrast (spread between the 1st and 99th percentile of gray level) or resolution (long side in px) is below its threshold, THEN THE Quality_Scorer SHALL mark the photo as poor and list each failing measure.
2.4 WHILE a page's photo is poor, THE Verify_Screen SHALL show the notice "This photo is hard to read: retake it, or check every amount".
2.5 WHILE a page's photo is poor, THE App SHALL haunt every name cell and every amount cell on that page.
2.6 THE Reader SHALL return, for every row, `rawAmount` (the amount exactly as written) and `rawName` (the name exactly as written), in the same single model call.
2.7 IF `rawAmount` is present and `parseRm(rawAmount)` is null, THEN THE App SHALL haunt the amount cell with the reason "amount unclear".
2.8 IF `rawAmount` is present and `parseRm(rawAmount)` differs from `amountSen`, THEN THE App SHALL haunt the amount cell.
2.9 IF the raw text of a cell is empty or contains "?", THEN THE App SHALL haunt that cell.
2.10 IF model confidence for a cell is below 0.8, THEN THE App SHALL haunt that cell (unchanged).
2.11 THE App SHALL decide all of this in one pure function, `hauntReasons(row, pageQuality)`, which returns the list of reasons for the name cell and for the amount cell. A cell is haunted if and only if its list is not empty.
2.12 THE Verify_Screen SHALL show the reasons (for example "blurry photo", "amount unclear") on every haunted cell.
2.13 IF a live read comes back without `rawAmount` or `rawName` on a row, THEN THE Read_Route SHALL reject it as a bad reading, so a live row is never read without the cross-check.
2.14 THE eval scorer SHALL use `hauntReasons`, with Page_Quality computed in Node from the JPEG, so measured flag capture matches the app.
2.15 WHERE `EVAL_ENDPOINT` is set, THE eval runner SHALL read pages through that deployed `/api/read-page` URL instead of calling Gemini, and SHALL not need `GEMINI_API_KEY`.

## Unchanged behaviour (regression guard)

3.1 WHEN no signal fires for a cell, THE App SHALL leave it unhaunted, so a confident, consistent read on a good photo still needs no confirmation.
3.2 THE reconcile check (page total against the sum of confirmed amounts) SHALL work as before.
3.3 THE App SHALL make one model call per page.
3.4 Demo mode (sample page, stored reading without raw text, no photo) SHALL behave as before: only the confidence signal applies.
3.5 Nothing is saved until every haunted cell is confirmed or corrected; saved rows hold no confidence, raw text or quality data.
3.6 The route SHALL still not log or store the image or model output.

## Properties to test

P1 A poor-quality page haunts every name and amount cell of every row.
P2 A `rawAmount` that disagrees with `amountSen` (parses to a different value, or does not parse) always haunts the amount cell.
P3 `hauntReasons` is deterministic (same input, same output) and never empty for a haunted cell; a cell is haunted iff its reasons are not empty.
P4 With good quality, no raw text and confidence at least 0.8, nothing is haunted.
P5 Quality scoring is deterministic; a flat gray image is poor; a sharp, high-contrast image of adequate size is not poor.

## Out of scope

A second model call (for example a verifier pass), changing the model chain, and tuning thresholds on real notebook photos (none were collected; thresholds come from the synthetic study set and are documented as such).
