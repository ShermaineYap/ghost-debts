import { cellKey, hauntedCells, type CellKey } from "./haunt";
import type { PageQuality } from "./quality";
import { parseRm } from "./money";
import type { VerifyRow } from "./schema";

/** Everything the verify screen edits. Pure: every function returns a new state. */
export interface VerifyState {
  rows: readonly VerifyRow[];
  /** Photo quality of the page; null when unknown or for demo pages. */
  quality: PageQuality | null;
  /** Cells the owner confirmed or corrected. */
  resolved: ReadonlySet<CellKey>;
  /** Cells whose value the owner changed. */
  corrected: ReadonlySet<CellKey>;
}

export interface EditResult {
  state: VerifyState;
  /** A message for the owner when the edit was rejected, else null. */
  error: string | null;
}

export const initVerifyState = (
  rows: readonly VerifyRow[],
  quality: PageQuality | null = null,
): VerifyState => ({
  rows,
  quality,
  resolved: new Set(),
  corrected: new Set(),
});

const withKey = (set: ReadonlySet<CellKey>, key: CellKey): Set<CellKey> =>
  new Set(set).add(key);

/** Confirm one haunted cell. Does nothing for any other key. */
export function confirmCell(state: VerifyState, key: CellKey): VerifyState {
  if (!hauntedCells(state.rows, state.quality).includes(key)) return state;
  return { ...state, resolved: withKey(state.resolved, key) };
}

function applyEdit(
  state: VerifyState,
  id: string,
  field: "name" | "amount",
  patch: Partial<VerifyRow>,
): VerifyState {
  const key = cellKey(id, field);
  return {
    ...state,
    rows: state.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    resolved: withKey(state.resolved, key),
    corrected: withKey(state.corrected, key),
  };
}

export function editName(state: VerifyState, id: string, text: string): EditResult {
  const name = text.trim();
  if (!state.rows.some((r) => r.id === id)) return { state, error: null };
  if (name.length === 0) return { state, error: "Please type a name." };
  return { state: applyEdit(state, id, "name", { customerName: name }), error: null };
}

export function editAmount(state: VerifyState, id: string, text: string): EditResult {
  if (!state.rows.some((r) => r.id === id)) return { state, error: null };
  const sen = parseRm(text);
  if (sen === null) {
    return { state, error: "Type an amount like 12.50 (no minus sign, two decimals at most)." };
  }
  return { state: applyEdit(state, id, "amount", { amountSen: sen }), error: null };
}

export function deleteRow(state: VerifyState, id: string): VerifyState {
  return { ...state, rows: state.rows.filter((r) => r.id !== id) };
}
