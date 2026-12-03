import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { MESSAGES } from "@/lib/clientRead";
import { SAMPLE_IMAGE_ALT, SAMPLE_IMAGE_URL, SAMPLE_READING_URL, loadSample } from "@/lib/sample";

const json = readFileSync(new URL("../public/samples/sample-page-1.json", import.meta.url), "utf8");

function staticFetch(over: Record<string, Response> = {}) {
  return vi.fn(async (url: RequestInfo | URL) => {
    const u = String(url);
    if (over[u]) return over[u];
    if (u === SAMPLE_READING_URL) return new Response(json);
    if (u === SAMPLE_IMAGE_URL) return new Response("<svg/>");
    throw new Error("unexpected fetch " + u);
  }) as unknown as typeof fetch;
}

describe("loadSample", () => {
  it("loads the reading and image using only the two static files", async () => {
    const f = staticFetch();
    const out = await loadSample(f);
    expect(out.ok && out.reading.rows.length).toBeGreaterThanOrEqual(8);
    expect(out.ok && out.imageAlt).toBe(SAMPLE_IMAGE_ALT);
    const urls = (f as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);
    expect(urls.sort()).toEqual([SAMPLE_IMAGE_URL, SAMPLE_READING_URL].sort());
    expect(urls.some((u: string) => u.includes("/api/"))).toBe(false);
  });

  it("alt text says the page is made up", () => {
    expect(SAMPLE_IMAGE_ALT).toMatch(/made-up/i);
  });

  it("fails friendly when a file is missing or invalid", async () => {
    const missing = staticFetch({ [SAMPLE_IMAGE_URL]: new Response("no", { status: 404 }) });
    expect(await loadSample(missing)).toEqual({ ok: false, message: MESSAGES.sampleFailed });
    const bad = staticFetch({ [SAMPLE_READING_URL]: new Response('{"rows":[{}]}') });
    expect(await loadSample(bad)).toEqual({ ok: false, message: MESSAGES.sampleFailed });
    const down = vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await loadSample(down)).toEqual({ ok: false, message: MESSAGES.sampleFailed });
  });
});
