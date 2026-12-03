"use client";

import { useMemo, useSyncExternalStore } from "react";
import { parsePages, KEYS, browserStore } from "@/lib/storage";
import type { StoredPage } from "@/lib/schema";

export const LEDGER_CHANGE_EVENT = "gd-change";

/** Tell every mounted ledger view that saved pages changed. */
export const notifyLedgerChanged = () => window.dispatchEvent(new Event(LEDGER_CHANGE_EVENT));

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(LEDGER_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(LEDGER_CHANGE_EVENT, callback);
  };
}

// The snapshot is a string so it is stable between renders.
function snapshot(): string {
  try {
    const store = browserStore();
    if (!store) return "unavailable";
    return `raw:${store.getItem(KEYS.pages) ?? ""}`;
  } catch {
    return "unavailable";
  }
}

export type LedgerState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "ready"; pages: StoredPage[] };

/** The saved pages, live. "unavailable" means unreadable, never "empty". */
export function useLedger(): LedgerState {
  const snap = useSyncExternalStore(subscribe, snapshot, () => "loading");
  return useMemo<LedgerState>(() => {
    if (snap === "loading") return { status: "loading" };
    if (snap === "unavailable") return { status: "unavailable" };
    const raw = snap.slice(4);
    const parsed = parsePages(raw === "" ? null : raw);
    return parsed.ok ? { status: "ready", pages: parsed.pages } : { status: "unavailable" };
  }, [snap]);
}
