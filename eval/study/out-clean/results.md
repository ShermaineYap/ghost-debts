# Evaluation results

Generated 2026-12-03T17:30:26.931Z via the deployed endpoint (model chain, see the x-reader-model header), by `npm run eval`. Pages: 4 read of 10. All pages are synthetic.

## Overall

| Measure | Result |
|---|---|
| Exact amount accuracy | 100.0% (35/35) |
| Name accuracy (case and space insensitive) | 100.0% (35/35) |
| Flag capture rate | n/a (0/0 wrong name or amount cells were haunted) |
| Haunted cells that were actually right | 3 |
| Pages with a poor photo (every name and amount haunted) | 0 of 4 |
| Average seconds per page | 5.8 |
| Written page total read correctly | 1/1 |
| Rows missing / extra | 0 / 0 |

## Per page

| Page | Rows | Amount | Name | Flag capture | Seconds |
|---|---|---|---|---|---|
| page01.jpg | | | | | failed: read failed: endpoint returned 502 (reader_failed attempt_timeout) |
| page02.jpg | 8 | 100.0% | 100.0% | n/a | 9.3 |
| page03.jpg | 10 | 100.0% | 100.0% | n/a | 8.8 |
| page04.jpg | 8 | 100.0% | 100.0% | n/a | 2.6 |
| page05.jpg | 9 | 100.0% | 100.0% | n/a | 2.5 |
| page06.jpg | | | | | failed: read failed: endpoint returned 502 (reader_failed attempt_timeout) |
| page07.jpg | | | | | failed: read failed: endpoint returned 502 (reader_failed upstream_503) |
| page08.jpg | | | | | failed: read failed: endpoint returned 502 (reader_failed attempt_timeout) |
| page09.jpg | | | | | failed: read failed: endpoint returned 502 (bad_reading) |
| page10.jpg | | | | | failed: read failed: endpoint returned 502 (reader_failed attempt_timeout) |

## Accuracy by field

| Field | Correct | Share |
|---|---|---|
| name | 35/35 | 100.0% |
| amount | 35/35 | 100.0% |
| date | 32/35 | 91.4% |
| item | 35/35 | 100.0% |
| isPayment | 35/35 | 100.0% |

Only name and amount carry a confidence, so only those two can be haunted.

## Wrong cells that were not flagged

| Page | Row | Field | Truth | Read | Confidence | Haunted |
|---|---|---|---|---|---|---|
| page04.jpg | 1 | date | 21/11 | (empty) | no confidence | **NO** |
| page04.jpg | 4 | date | 22/11 | 21/11 | no confidence | **NO** |
| page04.jpg | 7 | date | 23/11 | 22/11 | no confidence | **NO** |

## Method

- Rows are matched to the truth by order. A missing row counts as wrong and cannot be flagged; it is reported under rows missing.
- Flag capture rate is wrong name and amount cells that were haunted (confidence below 0.8) divided by all wrong name and amount cells.
- Overall figures pool every cell; they are not an average of page averages.
- Images are sent as they are, without the app's client-side resize, so use photos already at most 1600 px on the long side to match app behaviour.
