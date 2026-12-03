/**
 * Pure scoring for the measured study. No network, no file access, so it can
 * be checked without a Gemini key. run-eval.ts does the reading and writing.
 */
import { hauntReasons, reasonLabel, type HauntReason } from "../lib/haunt";
import type { PageQuality } from "../lib/quality";
import type { Reading } from "../lib/schema";

export interface TruthRow {
  date: string | null;
  customerName: string;
  item: string | null;
  amountSen: number;
  isPayment: boolean;
}

export interface Truth {
  rows: TruthRow[];
  /** From the optional final TOTAL row, in sen. */
  totalSen: number | null;
}

export const FIELDS = ["name", "amount", "date", "item", "isPayment"] as const;
export type Field = (typeof FIELDS)[number];
/** Only these two cells carry a confidence, so only they can be haunted. */
const FLAGGABLE: readonly Field[] = ["name", "amount"];

/** Minimal CSV reader: commas, double quotes, "" escapes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const EXPECTED_HEADER = ["date", "customerName", "item", "amountSen", "isPayment"];

function parseBool(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (["true", "1", "yes", "y"].includes(t)) return true;
  if (["false", "0", "no", "n", ""].includes(t)) return false;
  throw new Error(`isPayment must be true or false, got "${text}"`);
}

/** Parses a ground-truth CSV. A row whose date or customerName is TOTAL gives the page total. */
export function parseTruth(text: string): Truth {
  const table = parseCsv(text);
  const header = (table.shift() ?? []).map((h) => h.trim());
  if (header.join(",") !== EXPECTED_HEADER.join(",")) {
    throw new Error(`header must be ${EXPECTED_HEADER.join(",")}`);
  }
  const rows: TruthRow[] = [];
  let totalSen: number | null = null;
  table.forEach((cells, index) => {
    const line = index + 2;
    if (cells[0]?.trim().toUpperCase() === "TOTAL") while (cells.length < EXPECTED_HEADER.length) cells.push("");
    if (cells.length !== EXPECTED_HEADER.length) throw new Error(`line ${line}: expected 5 columns`);
    const [date, name, item, amount, paid] = cells.map((c) => c.trim());
    if (!/^\d+$/.test(amount)) throw new Error(`line ${line}: amountSen must be a whole number`);
    const isTotal = date.toUpperCase() === "TOTAL" || name.toUpperCase() === "TOTAL";
    if (isTotal) {
      if (index !== table.length - 1) throw new Error(`line ${line}: TOTAL must be the final row`);
      totalSen = Number(amount);
      return;
    }
    if (name === "") throw new Error(`line ${line}: customerName is empty`);
    rows.push({
      date: date === "" ? null : date,
      customerName: name,
      item: item === "" ? null : item,
      amountSen: Number(amount),
      isPayment: parseBool(paid),
    });
  });
  return { rows, totalSen };
}

/** Case and space insensitive: "Kak  Lina" equals "kak lina" and "KAKLINA". */
export const normName = (s: string): string => s.toLowerCase().replace(/\s+/g, "");
const normText = (s: string | null): string => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

export interface WrongCell {
  row: number;
  field: Field;
  truth: string;
  read: string;
  /** Null for fields that carry no confidence. */
  confidence: number | null;
  flagged: boolean;
  /** Why the app would haunt this cell; empty when it would not. */
  reasons: HauntReason[];
}

export interface FieldTally {
  correct: number;
  total: number;
}

export interface PageScore {
  truthRows: number;
  readRows: number;
  /** Truth rows with no read row at the same position. */
  missingRows: number;
  /** Read rows beyond the last truth row. */
  extraRows: number;
  fields: Record<Field, FieldTally>;
  /** Wrong name or amount cells, and how many of those were haunted. */
  wrongFlaggable: number;
  wrongFlagged: number;
  /** Haunted cells that were in fact right. */
  hauntedButRight: number;
  totalCheck: { truthSen: number; readSen: number | null; correct: boolean } | null;
  /** Photo quality used for the haunt rule; null when not computed. */
  quality: PageQuality | null;
  wrongCells: WrongCell[];
}

const emptyFields = (): Record<Field, FieldTally> => ({
  name: { correct: 0, total: 0 },
  amount: { correct: 0, total: 0 },
  date: { correct: 0, total: 0 },
  item: { correct: 0, total: 0 },
  isPayment: { correct: 0, total: 0 },
});

/**
 * Compare a reading with the truth, matching rows by position. A cell is
 * "flagged" when the app's `hauntReasons` rule would haunt it, given the
 * page photo quality (null when unknown).
 */
export function scorePage(
  truth: Truth,
  reading: Reading,
  quality: PageQuality | null = null,
): PageScore {
  const score: PageScore = {
    truthRows: truth.rows.length,
    readRows: reading.rows.length,
    missingRows: Math.max(0, truth.rows.length - reading.rows.length),
    extraRows: Math.max(0, reading.rows.length - truth.rows.length),
    fields: emptyFields(),
    wrongFlaggable: 0,
    wrongFlagged: 0,
    hauntedButRight: 0,
    totalCheck: null,
    quality,
    wrongCells: [],
  };

  truth.rows.forEach((t, i) => {
    const r = reading.rows[i];
    // A missing row counts as wrong in every field. It has no confidence, so it cannot be flagged.
    const reasons = r ? hauntReasons(r, quality) : null;
    const cells: Record<Field, { ok: boolean; truth: string; read: string; confidence: number | null }> = {
      name: {
        ok: !!r && normName(r.customerName) === normName(t.customerName),
        truth: t.customerName,
        read: r?.customerName ?? "(no row)",
        confidence: r ? r.nameConfidence : null,
      },
      amount: {
        ok: !!r && r.amountSen === t.amountSen,
        truth: String(t.amountSen),
        read: r ? String(r.amountSen) : "(no row)",
        confidence: r ? r.amountConfidence : null,
      },
      date: {
        ok: !!r && normText(r.date) === normText(t.date),
        truth: t.date ?? "",
        read: r ? (r.date ?? "") : "(no row)",
        confidence: null,
      },
      item: {
        ok: !!r && normText(r.item) === normText(t.item),
        truth: t.item ?? "",
        read: r ? (r.item ?? "") : "(no row)",
        confidence: null,
      },
      isPayment: {
        ok: !!r && r.isPayment === t.isPayment,
        truth: String(t.isPayment),
        read: r ? String(r.isPayment) : "(no row)",
        confidence: null,
      },
    };
    for (const field of FIELDS) {
      const c = cells[field];
      score.fields[field].total++;
      const cellWhy: HauntReason[] =
        reasons && (field === "name" || field === "amount") ? reasons[field] : [];
      const flagged = cellWhy.length > 0;
      if (c.ok) {
        score.fields[field].correct++;
        if (flagged) score.hauntedButRight++;
        continue;
      }
      if (r && FLAGGABLE.includes(field)) {
        score.wrongFlaggable++;
        if (flagged) score.wrongFlagged++;
      }
      score.wrongCells.push({
        row: i + 1,
        field,
        truth: c.truth,
        read: c.read,
        confidence: c.confidence,
        flagged,
        reasons: cellWhy,
      });
    }
  });

  if (truth.totalSen !== null) {
    score.totalCheck = {
      truthSen: truth.totalSen,
      readSen: reading.pageTotalSen,
      correct: reading.pageTotalSen === truth.totalSen,
    };
  }
  return score;
}

const ratio = (num: number, den: number): number | null => (den === 0 ? null : num / den);

/** Text for a list of haunt reasons, as the app shows them. */
export const describeReasons = (reasons: readonly HauntReason[]): string =>
  reasons.length === 0 ? "none" : reasons.map(reasonLabel).join(", ");

export interface Summary {
  pages: number;
  rows: number;
  missingRows: number;
  extraRows: number;
  amountAccuracy: number | null;
  nameAccuracy: number | null;
  /** Share of wrongly read name and amount cells that were flagged haunted. Null if none were wrong. */
  flagCaptureRate: number | null;
  wrongFlaggable: number;
  wrongFlagged: number;
  hauntedButRight: number;
  fields: Record<Field, FieldTally>;
  totalCheck: { correct: number; total: number } | null;
  /** Pages whose photo was judged poor. */
  poorPages: number;
}

/** Pool the cells of several pages. Overall figures are per cell, not an average of page averages. */
export function summarise(scores: readonly PageScore[]): Summary {
  const fields = emptyFields();
  let rows = 0,
    missingRows = 0,
    extraRows = 0,
    wrongFlaggable = 0,
    wrongFlagged = 0,
    hauntedButRight = 0,
    totals = 0,
    totalsRight = 0,
    poorPages = 0;
  for (const s of scores) {
    if (s.quality?.poor) poorPages++;
    rows += s.truthRows;
    missingRows += s.missingRows;
    extraRows += s.extraRows;
    wrongFlaggable += s.wrongFlaggable;
    wrongFlagged += s.wrongFlagged;
    hauntedButRight += s.hauntedButRight;
    for (const f of FIELDS) {
      fields[f].correct += s.fields[f].correct;
      fields[f].total += s.fields[f].total;
    }
    if (s.totalCheck) {
      totals++;
      if (s.totalCheck.correct) totalsRight++;
    }
  }
  return {
    pages: scores.length,
    rows,
    missingRows,
    extraRows,
    amountAccuracy: ratio(fields.amount.correct, fields.amount.total),
    nameAccuracy: ratio(fields.name.correct, fields.name.total),
    flagCaptureRate: ratio(wrongFlagged, wrongFlaggable),
    wrongFlaggable,
    wrongFlagged,
    hauntedButRight,
    fields,
    totalCheck: totals === 0 ? null : { correct: totalsRight, total: totals },
    poorPages,
  };
}
