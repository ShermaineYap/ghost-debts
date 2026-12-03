/**
 * Measured study: read every page in eval/pages/ with the app's reader and
 * compare it with the ground truth in eval/truth/ (same file name, .csv).
 *
 *   npm run eval            needs GEMINI_API_KEY (env or .env.local)
 *   EVAL_ENDPOINT=https://<site>/api/read-page npm run eval
 *                           reads through the deployed route; no key needed
 *
 * Optional: EVAL_PAGES, EVAL_TRUTH, EVAL_OUT (directories; defaults eval/pages,
 * eval/truth, eval/). EVAL_ENDPOINT must be an https URL (or http on localhost).
 *
 * Writes results.md and results.json. Uses the same prompt, model, schema,
 * validation and haunt rule (`hauntReasons`, with the photo quality computed
 * from the JPEG) as the app. Synthetic pages only.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { MAX_BYTES } from "../lib/image";
import { createGeminiClient, READER_MODEL, readPage } from "../lib/reader";
import { READ_TIMEOUT_MS } from "../lib/readRoute";
import { liveReadingSchema, type Reading } from "../lib/schema";
import { jpegQuality } from "./jpegQuality";
import {
  FIELDS,
  parseTruth,
  scorePage,
  summarise,
  type PageScore,
  type Summary,
  type WrongCell,
} from "./score";

const PAGES_DIR = path.resolve(process.cwd(), process.env.EVAL_PAGES ?? "eval/pages");
const TRUTH_DIR = path.resolve(process.cwd(), process.env.EVAL_TRUTH ?? "eval/truth");
const OUT_DIR = path.resolve(process.cwd(), process.env.EVAL_OUT ?? "eval");
const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export interface PageResult {
  page: string;
  ok: boolean;
  error?: string;
  seconds: number | null;
  score?: PageScore;
}

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    try {
      process.loadEnvFile(path.resolve(process.cwd(), file));
    } catch {
      /* file not present */
    }
  }
}

/** Reads one page through a deployed /api/read-page. Throws with a short reason. */
async function readViaEndpoint(url: string, bytes: Uint8Array): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body: bytes as unknown as BodyInit,
    signal: AbortSignal.timeout(READ_TIMEOUT_MS + 15_000),
  });
  const text = await res.text();
  if (!res.ok) {
    let why = "";
    try {
      const j = JSON.parse(text) as { error?: string; reason?: string };
      why = [j.error, j.reason].filter(Boolean).join(" ");
    } catch {
      /* not JSON */
    }
    throw new Error(`endpoint returned ${res.status}${why ? ` (${why})` : ""}`);
  }
  return text;
}

type Reader = (file: string, bytes: Uint8Array) => Promise<string | undefined>;

async function readOne(file: string, read: Reader): Promise<PageResult> {
  const page = path.basename(file);
  const truthPath = path.join(TRUTH_DIR, `${path.parse(file).name}.csv`);
  let truth;
  try {
    truth = parseTruth(readFileSync(truthPath, "utf8"));
  } catch (e) {
    return { page, ok: false, error: `truth file: ${(e as Error).message}`, seconds: null };
  }
  const bytes = new Uint8Array(readFileSync(file));
  if (bytes.byteLength > MAX_BYTES) {
    return { page, ok: false, error: "image is over 5 MB (the app rejects it too)", seconds: null };
  }
  const started = performance.now();
  try {
    const text = await read(file, bytes);
    const seconds = (performance.now() - started) / 1000;
    const parsed = liveReadingSchema.safeParse(JSON.parse(text ?? ""));
    if (!parsed.success) return { page, ok: false, error: "reader output failed validation", seconds };
    const quality = path.extname(file).toLowerCase().startsWith(".jp") ? jpegQuality(bytes) : null;
    return { page, ok: true, seconds, score: scorePage(truth, parsed.data as Reading, quality) };
  } catch (e) {
    return { page, ok: false, error: `read failed: ${(e as Error).message}`, seconds: null };
  }
}

const pct = (v: number | null) => (v === null ? "n/a" : `${(v * 100).toFixed(1)}%`);
const frac = (n: number, d: number) => `${n}/${d}`;

function cellText(c: WrongCell) {
  const conf = c.confidence === null ? "no confidence" : c.confidence.toFixed(2);
  return `| ${c.row} | ${c.field} | ${c.truth || "(empty)"} | ${c.read || "(empty)"} | ${conf} | ${c.flagged ? "yes" : "**NO**"} |`;
}

export function renderMarkdown(
  results: PageResult[],
  overall: Summary,
  avgSeconds: number | null,
  generatedAt: string,
): string {
  const ok = results.filter((r) => r.ok && r.score);
  const lines: string[] = [];
  lines.push("# Evaluation results", "");
  lines.push(
    `Generated ${generatedAt} via ${process.env.EVAL_ENDPOINT ? "the deployed endpoint (model chain, see the x-reader-model header)" : `\`${READER_MODEL}\``}, by \`npm run eval\`. Pages: ${ok.length} read of ${results.length}. All pages are synthetic.`,
    "",
  );
  lines.push("## Overall", "");
  lines.push("| Measure | Result |", "|---|---|");
  lines.push(`| Exact amount accuracy | ${pct(overall.amountAccuracy)} (${frac(overall.fields.amount.correct, overall.fields.amount.total)}) |`);
  lines.push(`| Name accuracy (case and space insensitive) | ${pct(overall.nameAccuracy)} (${frac(overall.fields.name.correct, overall.fields.name.total)}) |`);
  lines.push(`| Flag capture rate | ${pct(overall.flagCaptureRate)} (${frac(overall.wrongFlagged, overall.wrongFlaggable)} wrong name or amount cells were haunted) |`);
  lines.push(`| Haunted cells that were actually right | ${overall.hauntedButRight} |`);
  lines.push(`| Pages with a poor photo (every name and amount haunted) | ${overall.poorPages} of ${overall.pages} |`);
  lines.push(`| Average seconds per page | ${avgSeconds === null ? "n/a" : avgSeconds.toFixed(1)} |`);
  if (overall.totalCheck) {
    lines.push(`| Written page total read correctly | ${frac(overall.totalCheck.correct, overall.totalCheck.total)} |`);
  }
  lines.push(`| Rows missing / extra | ${overall.missingRows} / ${overall.extraRows} |`, "");

  lines.push("## Per page", "");
  lines.push("| Page | Rows | Amount | Name | Flag capture | Seconds |", "|---|---|---|---|---|---|");
  for (const r of results) {
    if (!r.ok || !r.score) {
      lines.push(`| ${r.page} | | | | | failed: ${r.error} |`);
      continue;
    }
    const s = r.score;
    lines.push(
      `| ${r.page} | ${s.truthRows} | ${pct(s.fields.amount.correct / s.fields.amount.total)} | ${pct(s.fields.name.correct / s.fields.name.total)} | ${s.wrongFlaggable === 0 ? "n/a" : pct(s.wrongFlagged / s.wrongFlaggable)} | ${r.seconds?.toFixed(1)} |`,
    );
  }
  lines.push("");

  lines.push("## Accuracy by field", "", "| Field | Correct | Share |", "|---|---|---|");
  for (const f of FIELDS) {
    const t = overall.fields[f];
    lines.push(`| ${f} | ${frac(t.correct, t.total)} | ${t.total === 0 ? "n/a" : pct(t.correct / t.total)} |`);
  }
  lines.push("", "Only name and amount carry a confidence, so only those two can be haunted.", "");

  const unflagged = ok.flatMap((r) =>
    r.score!.wrongCells.filter((c) => !c.flagged).map((c) => ({ page: r.page, c })),
  );
  lines.push("## Wrong cells that were not flagged", "");
  if (unflagged.length === 0) lines.push("None.", "");
  else {
    lines.push("| Page | Row | Field | Truth | Read | Confidence | Haunted |", "|---|---|---|---|---|---|---|");
    for (const { page, c } of unflagged) lines.push(cellText(c).replace("| ", `| ${page} | `));
    lines.push("");
  }

  lines.push(
    "## Method",
    "",
    "- Rows are matched to the truth by order. A missing row counts as wrong and cannot be flagged; it is reported under rows missing.",
    "- Flag capture rate is wrong name and amount cells that were haunted (confidence below 0.8) divided by all wrong name and amount cells.",
    "- Overall figures pool every cell; they are not an average of page averages.",
    "- Images are sent as they are, without the app's client-side resize, so use photos already at most 1600 px on the long side to match app behaviour.",
    "",
  );
  return lines.join("\n");
}

async function main() {
  loadEnv();
  const endpoint = process.env.EVAL_ENDPOINT?.trim();
  if (endpoint && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(endpoint)) {
    console.error("EVAL_ENDPOINT must be an https URL (http only for localhost).");
    process.exit(1);
  }
  const key = process.env.GEMINI_API_KEY;
  if (!endpoint && !key) {
    console.error("GEMINI_API_KEY is not set. Put it in .env.local or the environment, or set EVAL_ENDPOINT, then run npm run eval.");
    process.exit(1);
  }
  const pagesDir = PAGES_DIR;
  const files = readdirSync(pagesDir)
    .filter((f) => MIME[path.extname(f).toLowerCase()])
    .sort()
    .map((f) => path.join(pagesDir, f))
    .filter((f) => statSync(f).isFile());

  const withTruth = files.filter((f) => {
    const csv = path.join(TRUTH_DIR, `${path.parse(f).name}.csv`);
    try {
      statSync(csv);
      return true;
    } catch {
      console.warn(`skipping ${path.basename(f)}: no ${path.basename(csv)} in ${TRUTH_DIR}`);
      return false;
    }
  });
  if (withTruth.length === 0) {
    console.error("No page in the pages folder has a matching CSV in the truth folder. Nothing to evaluate.");
    process.exit(1);
  }

  let read: Reader;
  if (endpoint) {
    read = (_file, bytes) => readViaEndpoint(endpoint, bytes);
  } else {
    const client = createGeminiClient(key!);
    read = (file, bytes) =>
      readPage(bytes, client, AbortSignal.timeout(READ_TIMEOUT_MS), MIME[path.extname(file).toLowerCase()]);
  }
  const results: PageResult[] = [];
  for (const file of withTruth) {
    const r = await readOne(file, read);
    console.log(r.ok ? `ok   ${r.page} (${r.seconds?.toFixed(1)} s)` : `FAIL ${r.page}: ${r.error}`);
    results.push(r);
  }

  const scored = results.filter((r) => r.ok && r.score);
  const overall = summarise(scored.map((r) => r.score!));
  const times = scored.map((r) => r.seconds!).filter((s) => s !== null);
  const avgSeconds = times.length ? times.reduce((a, b) => a + b, 0) / times.length : null;
  const generatedAt = new Date().toISOString();

  writeFileSync(path.join(OUT_DIR, "results.md"), renderMarkdown(results, overall, avgSeconds, generatedAt));
  writeFileSync(
    path.join(OUT_DIR, "results.json"),
    JSON.stringify({ generatedAt, model: READER_MODEL, avgSecondsPerPage: avgSeconds, overall, pages: results }, null, 2) + "\n",
  );
  console.log(
    `amount ${pct(overall.amountAccuracy)}, name ${pct(overall.nameAccuracy)}, flag capture ${pct(overall.flagCaptureRate)}. Wrote results.md and results.json.`,
  );
  if (scored.length < results.length) process.exitCode = 1;
}

main();
