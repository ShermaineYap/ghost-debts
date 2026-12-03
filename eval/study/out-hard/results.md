# Evaluation results

Generated 2026-12-03T17:29:10.794Z via the deployed endpoint (model chain, see the x-reader-model header), by `npm run eval`. Pages: 8 read of 10. All pages are synthetic.

## Overall

| Measure | Result |
|---|---|
| Exact amount accuracy | 60.6% (40/66) |
| Name accuracy (case and space insensitive) | 87.9% (58/66) |
| Flag capture rate | 100.0% (34/34 wrong name or amount cells were haunted) |
| Haunted cells that were actually right | 98 |
| Pages with a poor photo (every name and amount haunted) | 8 of 8 |
| Average seconds per page | 9.0 |
| Written page total read correctly | 0/1 |
| Rows missing / extra | 0 / 1 |

## Per page

| Page | Rows | Amount | Name | Flag capture | Seconds |
|---|---|---|---|---|---|
| page01.jpg | 8 | 87.5% | 62.5% | 100.0% | 8.1 |
| page02.jpg | 8 | 75.0% | 100.0% | 100.0% | 3.2 |
| page03.jpg | | | | | failed: read failed: endpoint returned 502 (reader_failed upstream_503) |
| page04.jpg | 8 | 37.5% | 100.0% | 100.0% | 9.9 |
| page05.jpg | 9 | 44.4% | 88.9% | 100.0% | 9.2 |
| page06.jpg | | | | | failed: read failed: endpoint returned 502 (bad_reading) |
| page07.jpg | 11 | 100.0% | 100.0% | n/a | 20.3 |
| page08.jpg | 7 | 57.1% | 85.7% | 100.0% | 8.4 |
| page09.jpg | 8 | 25.0% | 62.5% | 100.0% | 7.4 |
| page10.jpg | 7 | 42.9% | 100.0% | 100.0% | 5.6 |

## Accuracy by field

| Field | Correct | Share |
|---|---|---|
| name | 58/66 | 87.9% |
| amount | 40/66 | 60.6% |
| date | 55/66 | 83.3% |
| item | 62/66 | 93.9% |
| isPayment | 66/66 | 100.0% |

Only name and amount carry a confidence, so only those two can be haunted.

## Wrong cells that were not flagged

| Page | Row | Field | Truth | Read | Confidence | Haunted |
|---|---|---|---|---|---|---|
| page04.jpg | 4 | item | beras 5kg | beras skg | no confidence | **NO** |
| page05.jpg | 7 | date | 21/11 | 20/11 | no confidence | **NO** |
| page05.jpg | 8 | date | 21/11 | 20/11 | no confidence | **NO** |
| page05.jpg | 9 | date | 21/11 | 20/11 | no confidence | **NO** |
| page07.jpg | 6 | item | sardin | cardin | no confidence | **NO** |
| page09.jpg | 1 | date | 7/11 | 1/1 | no confidence | **NO** |
| page09.jpg | 2 | date | 7/11 | 2/1 | no confidence | **NO** |
| page09.jpg | 3 | date | 7/11 | 2/1 | no confidence | **NO** |
| page09.jpg | 4 | date | 8/11 | 2/1 | no confidence | **NO** |
| page09.jpg | 5 | date | 8/11 | 2/1 | no confidence | **NO** |
| page09.jpg | 6 | date | 8/11 | 3/1 | no confidence | **NO** |
| page09.jpg | 7 | date | 9/11 | 4/1 | no confidence | **NO** |
| page09.jpg | 7 | item | maggi | maggie | no confidence | **NO** |
| page09.jpg | 8 | date | 9/11 | 4/1 | no confidence | **NO** |
| page10.jpg | 1 | item | beras 5kg | beras sky | no confidence | **NO** |

## Method

- Rows are matched to the truth by order. A missing row counts as wrong and cannot be flagged; it is reported under rows missing.
- Flag capture rate is wrong name and amount cells that were haunted (confidence below 0.8) divided by all wrong name and amount cells.
- Overall figures pool every cell; they are not an average of page averages.
- Images are sent as they are, without the app's client-side resize, so use photos already at most 1600 px on the long side to match app behaviour.
