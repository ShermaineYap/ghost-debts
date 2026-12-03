import type { VerifyRow } from "./schema";

/** A cell with confidence below this is haunted. Exactly 0.8 is not. */
export const HAUNT_THRESHOLD = 0.8;

export const isHaunted = (confidence: number): boolean =>
  confidence < HAUNT_THRESHOLD;

export type CellField = "name" | "amount";
export type CellKey = `${string}:${CellField}`;

export const cellKey = (rowId: string, field: CellField): CellKey =>
  `${rowId}:${field}`;

/** Keys of every haunted cell in the given rows. */
export function hauntedCells(rows: readonly VerifyRow[]): CellKey[] {
  const keys: CellKey[] = [];
  for (const row of rows) {
    if (isHaunted(row.nameConfidence)) keys.push(cellKey(row.id, "name"));
    if (isHaunted(row.amountConfidence)) keys.push(cellKey(row.id, "amount"));
  }
  return keys;
}

/** Haunted cells of the given rows that the owner has not resolved yet. */
export function unresolvedCells(
  rows: readonly VerifyRow[],
  resolved: ReadonlySet<CellKey>,
): CellKey[] {
  return hauntedCells(rows).filter((key) => !resolved.has(key));
}

/** True only when every haunted cell of the remaining rows is resolved. */
export function canSave(
  rows: readonly VerifyRow[],
  resolved: ReadonlySet<CellKey>,
): boolean {
  return unresolvedCells(rows, resolved).length === 0;
}
