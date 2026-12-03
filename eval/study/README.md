# Study pages (synthetic)

Data for the measured study. No real customers: every name and amount is invented.

- `truth/pageNN.csv`: ground truth (columns `date,customerName,item,amountSen,isPayment`, optional final `TOTAL` row = debts minus payments).
- `clean/pageNN.jpg`: the truth pages drawn in six handwriting-style fonts on ruled notebook paper, slightly rotated, with uneven light and sensor noise, to look like a phone photo.
- `hard/pageNN.jpg`: the same pages degraded like a bad phone photo: low resolution, out of focus, dim and washed out, smudges, heavy JPEG compression.

These pages were made outside the app (a small rendering script, not part of this repo) because there was no time to collect real shop notebooks. Font-drawn writing is easier than real handwriting, so the clean-set numbers are an upper bound.

`live-results-*.json`: each page sent to the deployed `/api/read-page` and scored with `eval/score.ts`.
- Clean set (10 pages, 87 rows): 100% amounts, 100% names, no wrong cells.
- Hard set, before the silent-misread fix (9 of 10 pages read; one hit free-tier rate limits on all retries; 79 rows): 58% amounts exact, 91% names, and only 3 of 40 wrong cells were flagged haunted. Gemini reported about 0.9 to 0.95 confidence on almost every cell, including wrong ones.
