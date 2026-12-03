import { describe, expect, it, vi } from "vitest";
import { handleReadPage, type ReadRouteDeps } from "@/lib/readRoute";
import type { ReaderClient, ReadRequest } from "@/lib/reader";

const SECRET = "test-secret-key-123";

const validReading = {
  rows: [
    {
      date: "3/12",
      customerName: "Kak Lina",
      item: "gula",
      amountSen: 450,
      isPayment: false,
      nameConfidence: 0.9,
      amountConfidence: 0.7,
      rawName: "Kak Lina",
      rawAmount: "4.50",
    },
  ],
  pageTotalSen: null,
};

function deps(
  generate: (req: ReadRequest) => Promise<string | undefined>,
  over: Partial<ReadRouteDeps> = {},
): { deps: ReadRouteDeps; generate: ReturnType<typeof vi.fn> } {
  const fn = vi.fn(generate);
  const client: ReaderClient = { generateText: fn };
  return {
    generate: fn,
    deps: { apiKey: SECRET, createClient: () => client, timeoutMs: 1000, ...over },
  };
}

const jpeg = (bytes: Uint8Array = new Uint8Array([1, 2, 3]), type = "image/jpeg") =>
  new Request("http://localhost/api/read-page", {
    method: "POST",
    headers: { "content-type": type },
    body: bytes as unknown as BodyInit,
  });

async function body(res: Response) {
  return res.text();
}

describe("read route", () => {
  it("never reaches the real network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { deps: d } = deps(async () => JSON.stringify(validReading));
    await handleReadPage(jpeg(), d);
    await handleReadPage(jpeg(new Uint8Array(0)), d);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("returns the validated reading with status 200 and no-store", async () => {
    const { deps: d, generate } = deps(async () => JSON.stringify(validReading));
    const res = await handleReadPage(jpeg(), d);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(validReading);
    const req = generate.mock.calls[0][0] as ReadRequest;
    expect(req.model).toMatch(/flash/);
    expect(req.mimeType).toBe("image/jpeg");
    expect(req.imageBase64).toBe(Buffer.from([1, 2, 3]).toString("base64"));
  });

  it("503 without a key, and does not call Gemini", async () => {
    const { deps: d, generate } = deps(async () => "{}", { apiKey: undefined });
    const res = await handleReadPage(jpeg(), d);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "reader_unavailable" });
    expect(generate).not.toHaveBeenCalled();
  });

  it("400 for an empty body or wrong type, without calling Gemini", async () => {
    const { deps: d, generate } = deps(async () => "{}");
    expect((await handleReadPage(jpeg(new Uint8Array(0)), d)).status).toBe(400);
    expect((await handleReadPage(jpeg(undefined, "text/plain"), d)).status).toBe(400);
    expect((await handleReadPage(jpeg(undefined, "image/png"), d)).status).toBe(400);
    expect(generate).not.toHaveBeenCalled();
  });

  it("413 for a body over 5 MB, accepts exactly 5 MB", async () => {
    const { deps: d, generate } = deps(async () => JSON.stringify(validReading));
    const over = await handleReadPage(jpeg(new Uint8Array(5 * 1024 * 1024 + 1)), d);
    expect(over.status).toBe(413);
    expect(generate).not.toHaveBeenCalled();
    const exact = await handleReadPage(jpeg(new Uint8Array(5 * 1024 * 1024)), d);
    expect(exact.status).toBe(200);
  });

  it("502 bad_reading for invalid JSON", async () => {
    const { deps: d } = deps(async () => "not json {");
    const res = await handleReadPage(jpeg(), d);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "bad_reading" });
  });

  it("502 bad_reading for empty model text", async () => {
    const { deps: d } = deps(async () => undefined);
    expect((await handleReadPage(jpeg(), d)).status).toBe(502);
  });

  it("502 bad_reading for schema failure, with no partial rows", async () => {
    const bad = {
      rows: [validReading.rows[0], { ...validReading.rows[0], amountSen: 4.5 }],
      pageTotalSen: null,
    };
    const { deps: d } = deps(async () => JSON.stringify(bad));
    const res = await handleReadPage(jpeg(), d);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "bad_reading" });
  });

  it("502 reader_failed when the client throws", async () => {
    const { deps: d } = deps(async () => {
      throw new Error("boom: " + SECRET);
    });
    const res = await handleReadPage(jpeg(), d);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: "reader_failed",
      reason: "upstream_error",
      model: "gemini-3.6-flash",
      tried: [["gemini-3.6-flash", "upstream_error"]],
    });
  });

  it("502 reader_failed on timeout", async () => {
    const { deps: d } = deps(() => new Promise(() => {}), { timeoutMs: 20 });
    const res = await handleReadPage(jpeg(), d);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: "reader_failed",
      reason: "timeout",
      model: "gemini-3.6-flash",
      tried: [["gemini-3.6-flash", "timeout"]],
    });
  });

  it("never puts the key in any response", async () => {
    const cases: Array<ReturnType<typeof deps>> = [
      deps(async () => JSON.stringify(validReading)),
      deps(async () => "nope"),
      deps(async () => {
        throw new Error(SECRET);
      }),
    ];
    for (const c of cases) {
      const res = await handleReadPage(jpeg(), c.deps);
      expect(await body(res)).not.toContain(SECRET);
      expect([...res.headers.values()].join(" ")).not.toContain(SECRET);
    }
  });

  it("does not log anything", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const { deps: d } = deps(async () => JSON.stringify(validReading));
    await handleReadPage(jpeg(), d);
    const { deps: d2 } = deps(async () => {
      throw new Error("x");
    });
    await handleReadPage(jpeg(), d2);
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    spies.forEach((s) => s.mockRestore());
  });

  it("rejects a reading whose rows lack the raw text", async () => {
    const { rawName: _n, rawAmount: _a, ...bare } = validReading.rows[0];
    void _n; void _a;
    const { deps: d } = deps(async () => JSON.stringify({ rows: [bare], pageTotalSen: null }));
    const res = await handleReadPage(jpeg(), d);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "bad_reading" });
  });
});
