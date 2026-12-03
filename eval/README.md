# Measured study

Checks how well the app's reader reads real notebook pages. It calls the same reader as the app (`lib/reader.ts`: same model, prompt, schema and zod validation).

## Add a page
1. Put a **synthetic** page photo in `eval/pages/` (`.jpg`, `.png` or `.webp`, at most 5 MB, ideally 1600 px on the long side). Never use a real customer's page.
2. Add `eval/truth/<same name>.csv` with this header and one line per written row, in page order:

```
date,customerName,item,amountSen,isPayment
1/12,Kak Lina,"gula, minyak",1250,false
2/12,Kak Lina,bayar,1000,true
TOTAL,,,250,
```

`amountSen` is a whole number of sen. `isPayment` is `true` or `false`. The optional last row starts with `TOTAL` and gives the written page total in sen.

## Run
```
npm run eval        # needs GEMINI_API_KEY in the environment or .env.local
```
Writes `eval/results.md` and `eval/results.json`. Pages without a CSV are skipped with a warning.

## What is measured
- Exact amount accuracy and name accuracy (case and space insensitive), matched by row order.
- Flag capture rate: of the name and amount cells the reader got wrong, the share it marked haunted (confidence below 0.8).
- Average seconds per page.
- `score.ts` holds the pure scoring code; `run-eval.ts` does the reading and file writing.
