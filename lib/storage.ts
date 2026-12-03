import { z } from "zod";
import { storedPageSchema, type StoredPage } from "./schema";

/** The slice of the Storage API we use, so tests can fake it. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const KEYS = {
  pages: "gd:pages",
  notice: "gd:privacyNoticeAcknowledged",
  daily: "gd:dailyReads",
} as const;

export const DAILY_LIMIT = 10;

/** The browser's localStorage, or null when unavailable (SSR, blocked). */
export function browserStore(): KeyValueStore | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function read(store: KeyValueStore | null, key: string): string | null {
  try {
    return store ? store.getItem(key) : null;
  } catch {
    return null;
  }
}

function write(store: KeyValueStore | null, key: string, value: string): boolean {
  try {
    if (!store) return false;
    store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

// ---- privacy notice -------------------------------------------------------

export const hasAcknowledgedNotice = (store: KeyValueStore | null): boolean =>
  read(store, KEYS.notice) === "1";

export const acknowledgeNotice = (store: KeyValueStore | null): boolean =>
  write(store, KEYS.notice, "1");

// ---- daily limit on live reads -------------------------------------------

/** Local calendar date as YYYY-MM-DD. */
export function localDateKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const dailySchema = z.object({ date: z.string(), count: z.int().nonnegative() });

export function getDailyCount(store: KeyValueStore | null, now: Date): number {
  const raw = read(store, KEYS.daily);
  if (!raw) return 0;
  try {
    const parsed = dailySchema.safeParse(JSON.parse(raw));
    if (parsed.success && parsed.data.date === localDateKey(now)) {
      return parsed.data.count;
    }
  } catch {
    // fall through
  }
  return 0;
}

export const dailyLimitReached = (store: KeyValueStore | null, now: Date): boolean =>
  getDailyCount(store, now) >= DAILY_LIMIT;

/** Call only after a valid live reading came back. */
export function recordLiveRead(store: KeyValueStore | null, now: Date): boolean {
  const count = getDailyCount(store, now) + 1;
  return write(store, KEYS.daily, JSON.stringify({ date: localDateKey(now), count }));
}

// ---- saved pages ----------------------------------------------------------

export type PagesResult =
  | { ok: true; pages: StoredPage[] }
  | { ok: false };

/** Parses the raw stored string. Never reports corrupt data as empty, so a later write cannot wipe it. */
export function parsePages(raw: string | null): PagesResult {
  if (raw === null) return { ok: true, pages: [] };
  try {
    const parsed = z.array(storedPageSchema).safeParse(JSON.parse(raw));
    return parsed.success ? { ok: true, pages: parsed.data } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** Never reports corrupt data as empty, so a later write cannot wipe it. */
export function readPages(store: KeyValueStore | null): PagesResult {
  if (!store) return { ok: false };
  try {
    return parsePages(store.getItem(KEYS.pages));
  } catch {
    return { ok: false };
  }
}

/** Appends one page with a single write. Returns false and changes nothing on failure. */
export function appendPage(store: KeyValueStore | null, page: StoredPage): boolean {
  const current = readPages(store);
  if (!current.ok) return false;
  return write(store, KEYS.pages, JSON.stringify([...current.pages, page]));
}

/** Replaces all saved pages with a single write. Returns false and changes nothing on failure. */
export function replacePages(store: KeyValueStore | null, pages: readonly StoredPage[]): boolean {
  return write(store, KEYS.pages, JSON.stringify(pages));
}
