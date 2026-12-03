# Study pages (synthetic)

Data for the measured study. No real customers: every name and amount is invented.

- `truth/pageNN.csv`: ground truth (columns `date,customerName,item,amountSen,isPayment`, optional final `TOTAL` row = debts minus payments).
- `clean/pageNN.jpg`: the truth pages drawn in six handwriting-style fonts on ruled notebook paper, slightly rotated, with uneven light and sensor noise, to look like a phone photo.
- `hard/pageNN.jpg`: the same pages degraded like a bad phone photo: low resolution, out of focus, dim and washed out, smudges, heavy JPEG compression.

These pages were made outside the app (a small rendering script, not part of this repo) because there was no time to collect real shop notebooks. Font-drawn writing is easier than real handwriting, so the clean-set numbers are an upper bound.

`live-results-*.json`: each page sent to the deployed `/api/read-page` and scored with `eval/score.ts`.
- Clean set (10 pages, 87 rows): 100% amounts, 100% names, no wrong cells.
- Hard set, before the silent-misread fix (9 of 10 pages read; one hit free-tier rate limits on all retries; 79 rows): 58% amounts exact, 91% names, and only 3 of 40 wrong cells were flagged haunted. Gemini reported about 0.9 to 0.95 confidence on almost every cell, including wrong ones.

## After the silent-misreads fix (not yet measured live)

The app now haunts a cell from independent signals (`lib/haunt.ts` `hauntReasons`): photo quality, raw text cross-check, and confidence. What can be said without a live run:

- Photo quality, computed offline from the JPEGs with `lib/quality.ts`: all 10 clean pages are fine and all 10 hard pages are poor (low contrast and low resolution). On a poor page every name and amount cell is haunted, so all 40 wrong cells in `live-results-hard-before.json` would have been haunted (3/40 before). The price is that the right name and amount cells on those pages are haunted too, so the owner checks every cell.
- The clean set is not affected by the photo signal. A confident, self-consistent misread on a good photo is still caught only if `rawAmount` disagrees with `amountSen`; that part needs a live run to measure.
- The thresholds were chosen with these synthetic pages. The sharpness threshold never fired on them (sensor noise keeps Laplacian variance high), so real blur is only unit-tested.

To measure the live rate after deploying: see "Run" in `eval/README.md` (`EVAL_ENDPOINT`).
