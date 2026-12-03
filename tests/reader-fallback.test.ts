import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { handleReadPage, type ReadRouteDeps } from "@/lib/readRoute";
import {
  modelResponseSchema,
  READER_MODELS,
  type ReaderClient,
  type ReadRequest,
} from "@/lib/reader";

const [M1, M2, M3] = READER_MODELS;
const validText = JSON.stringify({ rows: [], pageTotalSen: null });

const httpError = (status: number, message = "upstream said no") =>
  Object.assign(new Error(message), { status });

function setup(
  script: (model: string) => Promise<string | undefined>,
  apiKey = "test-key-abcdef123456",
) {
  const generate = vi.fn((req: ReadRequest) => script(req.model));
  const client: ReaderClient = { generateText: generate };
  const deps: ReadRouteDeps = { apiKey, createClient: () => client, timeoutMs: 1000 };
  return { generate, deps };
}

const post = (bytes: Uint8Array = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])) =>
  new Request("http://localhost/api/read-page", {
    method: "POST",
    headers: { "content-type": "image/jpeg" },
    body: bytes as unknown as BodyInit,
  });

const modelsCalled = (g: { mock: { calls: [ReadRequest][] } }) => g.mock.calls.map((c) => c[0].model);

describe("model chain", () => {
  it("is 3.8, 3.7, 2.5 in that order", () => {
    expect([...READER_MODELS]).toEqual(["gemini-3.8-flash", "gemini-3.7-flash", "gemini-2.5-flash"]);
  });

  it("uses the first model when it works and reports it in x-reader-model", async () => {
    const { deps, generate } = setup(async () => validText);
    const res = await handleReadPage(post(), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-reader-model")).toBe(M1);
    expect(modelsCalled(generate)).toEqual([M1]);
  });

  it.each([400, 403, 404, 429])("moves on after a %i", async (status) => {
    const { deps, generate } = setup(async (m) => {
      if (m === M1) throw httpError(status);
      return validText;
    });
    const res = await handleReadPage(post(), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-reader-model")).toBe(M2);
    expect(modelsCalled(generate)).toEqual([M1, M2]);
  });

  it("moves on after a model-not-found error with no status", async () => {
    const { deps } = setup(async (m) => {
      if (m !== M3) throw new Error("models/x is not found for API version");
      return validText;
    });
    const res = await handleReadPage(post(), deps);
    expect(res.headers.get("x-reader-model")).toBe(M3);
  });

  it("does not move on after a 401", async () => {
    const { deps, generate } = setup(async () => {
      throw httpError(401);
    });
    const res = await handleReadPage(post(), deps);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "reader_failed", reason: "upstream_401", model: M1 });
    expect(modelsCalled(generate)).toEqual([M1]);
  });

  it.each([500, 502, 503, 504])("retries once on %i, then succeeds on the same model", async (status) => {
    let calls = 0;
    const { deps, generate } = setup(async () => {
      if (calls++ === 0) throw httpError(status);
      return validText;
    });
    const res = await handleReadPage(post(), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-reader-model")).toBe(M1);
    expect(modelsCalled(generate)).toEqual([M1, M1]);
  });

  it.each([500, 502, 503, 504])("after two %i on a model, moves to the next", async (status) => {
    const { deps, generate } = setup(async (m) => {
      if (m === M1) throw httpError(status);
      return validText;
    });
    const res = await handleReadPage(post(), deps);
    expect(res.headers.get("x-reader-model")).toBe(M2);
    expect(modelsCalled(generate)).toEqual([M1, M1, M2]);
  });

  it("does not retry the same model on 403 or 429", async () => {
    const { deps, generate } = setup(async (m) => {
      if (m === M1) throw httpError(429);
      return validText;
    });
    await handleReadPage(post(), deps);
    expect(modelsCalled(generate)).toEqual([M1, M2]);
  });

  it("waits about 600 ms before the retry", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const { deps, generate } = setup(async () => {
        if (calls++ === 0) throw httpError(503);
        return validText;
      });
      const pending = handleReadPage(post(), deps);
      await vi.advanceTimersByTimeAsync(500);
      expect(generate).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(150);
      const res = await pending;
      expect(generate).toHaveBeenCalledTimes(2);
      expect(res.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it("when every model keeps returning 503, tries each twice and reports the last", async () => {
    const { deps, generate } = setup(async () => {
      throw httpError(503);
    });
    // Three retry pauses of 600 ms need more than the default 1 s test timeout.
    const res = await handleReadPage(post(), { ...deps, timeoutMs: 10_000 });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "reader_failed", reason: "upstream_503", model: M3 });
    expect(modelsCalled(generate)).toEqual([M1, M1, M2, M2, M3, M3]);
  });

  it("a timeout during the retry pause stops the chain with reason timeout", async () => {
    const { deps, generate } = setup(async () => {
      throw httpError(503);
    });
    const res = await handleReadPage(post(), { ...deps, timeoutMs: 200 });
    expect(res.status).toBe(502);
    const body = (await res.json()) as { reason: string };
    expect(body.reason).toBe("timeout");
    expect(generate).toHaveBeenCalledTimes(1);
  });
});

describe("response schema", () => {
  it("uses only standard JSON Schema keywords, no OpenAPI nullable", () => {
    expect(JSON.stringify(modelResponseSchema)).not.toContain("nullable");
    expect(JSON.stringify(modelResponseSchema)).not.toMatch(/"type":"[A-Z]/);
  });
});

describe("safe reason", () => {
  it("never contains the key, message text or any input bytes", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.stringMatching(/^AIza[A-Za-z0-9_-]{16,40}$/),
        fc.uint8Array({ minLength: 12, maxLength: 64 }),
        fc.oneof(fc.constant(undefined), fc.integer({ min: 100, max: 599 })),
        async (key, bytes, status) => {
          const b64 = Buffer.from(bytes).toString("base64");
          const hex = Buffer.from(bytes).toString("hex");
          const leaky = `key=${key} image=${b64} hex=${hex} output={"rows":[]}`;
          const { deps } = setup(async () => {
            throw Object.assign(new Error(leaky), status === undefined ? {} : { status });
          }, key);
          const res = await handleReadPage(post(bytes), deps);
          const text = await res.text();
          const all = text + [...res.headers.values()].join(" ");
          expect(res.status).toBe(502);
          expect(all).not.toContain(key);
          expect(all).not.toContain(b64);
          expect(all).not.toContain(hex);
          const body = JSON.parse(text) as { error: string; reason: string; model?: string };
          expect(body.reason).toMatch(/^(upstream_[1-5]\d\d|upstream_error|model_unavailable|timeout)$/);
          expect(READER_MODELS as readonly string[]).toContain(body.model);
        },
      ),
      { numRuns: 100 },
    );
  });
});
