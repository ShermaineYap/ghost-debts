import { parseRm } from "./money";
import type { PageQuality } from "./quality";
import type { Row, VerifyRow } from "./schema";

/** A cell with confidence below this is haunted. Exactly 0.8 is not. */
export const HAUNT_THRESHOLD = 0.8;

export const isHaunted = (confidence: number): boolean =>
  confidence < HAUNT_THRESHOLD;

export type CellField = "name" | "amount";
export type CellKey = `${string}:${CellField}`;

export const cellKey = (rowId: string, field: CellField): CellKey =>
  `${rowId}:${field}`;

export type HauntReason =
  | "blurry_photo"
  | "low_contrast"
  | "low_resolution"
  | "amount_unclear"
  | "amount_mismatch"
  | "name_unclear"
  | "low_confidence";

const LABELS: Record<HauntReason, string> = {
  blurry_photo: "blurry photo",
  low_contrast: "dim photo",
  low_resolution: "low-resolution photo",
  amount_unclear: "amount unclear",
  amount_mismatch: "amount differs from the handwriting",
  name_unclear: "name unclear",
  low_confidence: "reader unsure",
};

/** Short text shown on a haunted cell. */
export const reasonLabel = (reason: HauntReason): string => LABELS[reason];

export interface CellReasons {
  name: HauntReason[];
  amount: HauntReason[];
}

/** The fields of a row that the rule reads. */
export type HauntInput = Pick<
  Row,
  "amountSen" | "nameConfidence" | "amountConfidence" | "rawAmount" | "rawName"
>;

const unclear = (raw: string): boolean => raw.trim() === "" || raw.includes("?");

function pageReasons(quality: PageQuality | null): HauntReason[] {
  if (!quality?.poor) return [];
  const out: HauntReason[] = [];
  if (quality.reasons.includes("blurry")) out.push("blurry_photo");
  if (quality.reasons.includes("low_contrast")) out.push("low_contrast");
  if (quality.reasons.includes("low_resolution")) out.push("low_resolution");
  // A poor photo must always give a reason, even if the verdict came without one.
  return out.length > 0 ? out : ["blurry_photo"];
}

/**
 * The one rule for haunting. Returns why the name cell and the amount cell
 * of a row are haunted; an empty list means the cell is not haunted.
 * Pure and deterministic. Signals: page photo quality, raw text cross-check
 * (only when the raw text is present), and the model's own confidence.
 */
export function hauntReasons(row: HauntInput, quality: PageQuality | null): CellReasons {
  const page = pageReasons(quality);
  const name: HauntReason[] = [...page];
  const amount: HauntReason[] = [...page];

  if (row.rawName !== undefined && unclear(row.rawName)) name.push("name_unclear");
  if (row.rawAmount !== undefined) {
    if (unclear(row.rawAmount)) amount.push("amount_unclear");
    else {
      const parsed = parseRm(row.rawAmount);
      if (parsed === null) amount.push("amount_unclear");
      else if (parsed !== row.amountSen) amount.push("amount_mismatch");
    }
  }
  if (isHaunted(row.nameConfidence)) name.push("low_confidence");
  if (isHaunted(row.amountConfidence)) amount.push("low_confidence");
  return { name, amount };
}

/** Reasons for one cell. */
export const cellReasons = (
  row: HauntInput,
  field: CellField,
  quality: PageQuality | null,
): HauntReason[] => hauntReasons(row, quality)[field];

/** Keys of every haunted cell in the given rows. */
export function hauntedCells(
  rows: readonly VerifyRow[],
  quality: PageQuality | null = null,
): CellKey[] {
  const keys: CellKey[] = [];
  for (const row of rows) {
    const r = hauntReasons(row, quality);
    if (r.name.length > 0) keys.push(cellKey(row.id, "name"));
    if (r.amount.length > 0) keys.push(cellKey(row.id, "amount"));
  }
  return keys;
}

/** Haunted cells of the given rows that the owner has not resolved yet. */
export function unresolvedCells(
  rows: readonly VerifyRow[],
  resolved: ReadonlySet<CellKey>,
  quality: PageQuality | null = null,
): CellKey[] {
  return hauntedCells(rows, quality).filter((key) => !resolved.has(key));
}

/** True only when every haunted cell of the remaining rows is resolved. */
export function canSave(
  rows: readonly VerifyRow[],
  resolved: ReadonlySet<CellKey>,
  quality: PageQuality | null = null,
): boolean {
  return unresolvedCells(rows, resolved, quality).length === 0;
}
