import { describe, expect, it, vi } from "vitest";
import { MESSAGES, checkFile, readLive } from "@/lib/clientRead";

const MB5 = 5 * 1024 * 1024;

describe("checkFile", () => {
  it("accepts jpeg, png, webp up to exactly 5 MB", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      expect(checkFile({ type, size: MB5 })).toBeNull();
    }
  });
  it("rejects other types and anything over 5 MB", () => {
    expect(checkFile({ type: "image/gif", size: 10 })).toBe(MESSAGES.badType);
    expect(checkFile({ type: "application/pdf", size: 10 })).toBe(MESSAGES.badType);
    expect(checkFile({ type: "image/jpeg", size: MB5 + 1 })).toBe(MESSAGES.tooBig);
  });
});

const reply = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

const good = {
  rows: [{ date: null, customerName: "A", item: null, amountSen: 1, isPayment: false, nameConfidence: 1, amountConfidence: 1, rawName: "A", rawAmount: "0.01" }],
  pageTotalSen: null,
};

describe("readLive", () => {
  const blob = new Blob([new Uint8Array([1])], { type: "image/jpeg" });

  it("returns a validated reading", async () => {
    const out = await readLive(blob, reply(good));
    expect(out.ok && out.reading.rows.length).toBe(1);
  });
  it("posts the blob as image/jpeg", async () => {
    const f = reply(good);
    await readLive(blob, f);
    const [, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers["Content-Type"]).toBe("image/jpeg");
    expect(init.body).toBe(blob);
  });
  it("maps route errors to friendly messages", async () => {
    expect(await readLive(blob, reply({ error: "reader_unavailable" }, 503))).toEqual({ ok: false, message: MESSAGES.unavailable });
    expect(await readLive(blob, reply({ error: "bad_reading" }, 502))).toEqual({ ok: false, message: MESSAGES.badReading });
    expect(await readLive(blob, reply({ error: "reader_failed" }, 502))).toEqual({ ok: false, message: MESSAGES.failed });
  });
  it("rejects a 200 whose body fails the schema", async () => {
    expect(await readLive(blob, reply({ rows: [{ amountSen: 1.5 }], pageTotalSen: null }))).toEqual({ ok: false, message: MESSAGES.badReading });
  });
  it("treats zero rows as a message, not a verify screen", async () => {
    expect(await readLive(blob, reply({ rows: [], pageTotalSen: null }))).toEqual({ ok: false, message: MESSAGES.noRows });
  });
  it("handles network failure and non-JSON bodies", async () => {
    const down = vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await readLive(blob, down)).toEqual({ ok: false, message: MESSAGES.failed });
    const html = vi.fn(async () => new Response("<html>", { status: 500 })) as unknown as typeof fetch;
    expect(await readLive(blob, html)).toEqual({ ok: false, message: MESSAGES.failed });
  });
});
