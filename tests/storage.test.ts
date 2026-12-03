import { describe, expect, it } from "vitest";
import {
  DAILY_LIMIT,
  KEYS,
  acknowledgeNotice,
  appendPage,
  dailyLimitReached,
  getDailyCount,
  hasAcknowledgedNotice,
  readPages,
  recordLiveRead,
  type KeyValueStore,
} from "@/lib/storage";

class FakeStore implements KeyValueStore {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

const throwing: KeyValueStore = {
  getItem() {
    throw new Error("blocked");
  },
  setItem() {
    throw new Error("quota");
  },
};

describe("storage wrapper", () => {
  it("does not throw when storage is blocked or missing", () => {
    for (const s of [throwing, null]) {
      expect(hasAcknowledgedNotice(s)).toBe(false);
      expect(acknowledgeNotice(s)).toBe(false);
      expect(getDailyCount(s, new Date())).toBe(0);
      expect(recordLiveRead(s, new Date())).toBe(false);
      expect(readPages(s).ok).toBe(false);
    }
  });

  it("remembers the privacy notice acknowledgement", () => {
    const s = new FakeStore();
    expect(hasAcknowledgedNotice(s)).toBe(false);
    acknowledgeNotice(s);
    expect(hasAcknowledgedNotice(s)).toBe(true);
  });

  it("counts live reads per local day and resets on a new day", () => {
    const s = new FakeStore();
    const day1 = new Date(2026, 11, 3, 10, 0);
    const day1Late = new Date(2026, 11, 3, 23, 59);
    const day2 = new Date(2026, 11, 4, 0, 1);
    for (let i = 0; i < DAILY_LIMIT; i++) recordLiveRead(s, i % 2 ? day1 : day1Late);
    expect(getDailyCount(s, day1)).toBe(DAILY_LIMIT);
    expect(dailyLimitReached(s, day1)).toBe(true);
    expect(getDailyCount(s, day2)).toBe(0);
    expect(dailyLimitReached(s, day2)).toBe(false);
  });

  it("treats a corrupt counter as zero", () => {
    const s = new FakeStore();
    s.setItem(KEYS.daily, "{nope");
    expect(getDailyCount(s, new Date())).toBe(0);
  });

  it("refuses to overwrite corrupt saved pages", () => {
    const s = new FakeStore();
    s.setItem(KEYS.pages, "{corrupt");
    const ok = appendPage(s, { pageId: "p", savedAt: "x", isSample: false, rows: [] });
    expect(ok).toBe(false);
    expect(s.getItem(KEYS.pages)).toBe("{corrupt");
  });
});
