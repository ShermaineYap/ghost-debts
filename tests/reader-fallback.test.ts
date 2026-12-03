import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { handleReadPage, type ReadRouteDeps } from "@/lib/readRoute";
import {
  modelResponseSchema,
  READER_MODELS,
  thinkingFor,
  type ReaderClient,
  type ReadRequest,
} from "@/lib/reader";

const [M1, M2, M3, M4, M5] = READER_MODELS;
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
  it("is the older stable models first, then 3.8, 3.7, then flash-lite", () => {
    expect([...READER_MODELS]).toEqual([
      "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3.8-flash",
      "gemini-3.7-flash",
      "gemini-3.5-flash-lite",
    ]);
  });

  it("uses the first model when it works and reports it in x-reader-model", async () => {
    const { deps, generate } = setup(async () => validText);
    const res = await handleReadPage(post(), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-reader-model")).toBe(M1);
    expect(modelsCalled(generate)).toEqual([M1]);
  });

  it.each([400, 403, 404, 429, 500, 502, 503, 504])(
    "moves straight to the next model after a %i, with no same-model retry",
    async (status) => {
      const { deps, generate } = setup(async (m) => {
        if (m === M1) throw httpError(status);
        return validText;
      });
      const res = await handleReadPage(post(), deps);
      expect(res.status).toBe(200);
      expect(res.headers.get("x-reader-model")).toBe(M2);
      expect(modelsCalled(generate)).toEqual([M1, M2]);
    },
  );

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
    expect(await res.json()).toEqual({
      error: "reader_failed",
      reason: "upstream_401",
      model: M1,
      tried: [[M1, "upstream_401"]],
    });
    expect(modelsCalled(generate)).toEqual([M1]);
  });

  it("reports the last model, its reason and every [model, reason] pair when all fail", async () => {
    const reasons: Record<string, number> = {
      [M1]: 503,
      [M2]: 404,
      [M3]: 429,
      [M4]: 503,
      [M5]: 500,
    };
    const { deps, generate } = setup(async (m) => {
      throw httpError(reasons[m]);
    });
    const res = await handleReadPage(post(), deps);
    expect(res.status).toBe(502);
    expect(res.headers.get("x-reader-model")).toBeNull();
    expect(await res.json()).toEqual({
      error: "reader_failed",
      reason: "upstream_500",
      model: M5,
      tried: [
        [M1, "upstream_503"],
        [M2, "upstream_404"],
        [M3, "upstream_429"],
        [M4, "upstream_503"],
        [M5, "upstream_500"],
      ],
    });
    expect(modelsCalled(generate)).toEqual([...READER_MODELS]);
  });

  it("a bad reading from a working model does not trigger fallback", async () => {
    const { deps, generate } = setup(async () => "not json");
    const res = await handleReadPage(post(), deps);
    expect(await res.json()).toEqual({ error: "bad_reading" });
    expect(modelsCalled(generate)).toEqual([M1]);
  });
});

describe("per-attempt timeout", () => {
  it("abandons a model after 10 s and tries the next", async () => {
    vi.useFakeTimers();
    try {
      const { deps, generate } = setup(async (m) =>
        m === M1 ? new Promise<string>(() => {}) : validText,
      );
      const pending = handleReadPage(post(), { ...deps, timeoutMs: 45_000 });
      await vi.advanceTimersByTimeAsync(9_900);
      expect(generate).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(200);
      const res = await pending;
      expect(res.status).toBe(200);
      expect(res.headers.get("x-reader-model")).toBe(M2);
      expect(modelsCalled(generate)).toEqual([M1, M2]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("passes an abort signal that fires at the 10 s cap", async () => {
    vi.useFakeTimers();
    try {
      const signals: AbortSignal[] = [];
      const client: ReaderClient = {
        generateText: (req) => {
          signals.push(req.signal);
          return req.model === M1 ? new Promise<string>(() => {}) : Promise.resolve(validText);
        },
      };
      const pending = handleReadPage(post(), {
        apiKey: "k",
        createClient: () => client,
        timeoutMs: 45_000,
      });
      await vi.advanceTimersByTimeAsync(10_100);
      await pending;
      expect(signals[0].aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the overall budget stops the chain with reason timeout and the tried list", async () => {
    vi.useFakeTimers();
    try {
      const { deps, generate } = setup(() => new Promise<string>(() => {}));
      const pending = handleReadPage(post(), { ...deps, timeoutMs: 25_000 });
      await vi.advanceTimersByTimeAsync(25_100);
      const res = await pending;
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({
        error: "reader_failed",
        reason: "timeout",
        model: M3,
        tried: [
          [M1, "attempt_timeout"],
          [M2, "attempt_timeout"],
          [M3, "timeout"],
        ],
      });
      expect(modelsCalled(generate)).toEqual([M1, M2, M3]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("all attempts timing out lists attempt_timeout for each model", async () => {
    vi.useFakeTimers();
    try {
      const { deps } = setup(() => new Promise<string>(() => {}));
      const pending = handleReadPage(post(), { ...deps, timeoutMs: 60_000 });
      await vi.advanceTimersByTimeAsync(50_100);
      const body = (await (await pending).json()) as { reason: string; model: string; tried: string[][] };
      expect(body.reason).toBe("attempt_timeout");
      expect(body.model).toBe(M5);
      expect(body.tried.map((t) => t[1])).toEqual(Array(5).fill("attempt_timeout"));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("thinking level", () => {
  it("is LOW for 3.8 Flash (it rejects MINIMAL) and MINIMAL for the others", () => {
    expect(thinkingFor("gemini-3.8-flash")).toBe("LOW");
    for (const m of READER_MODELS.filter((x) => x !== "gemini-3.8-flash")) {
      expect(thinkingFor(m)).toBe("MINIMAL");
    }
  });

  it("is sent with every request", async () => {
    const { deps, generate } = setup(async (m) => {
      if (m !== M3) throw httpError(503);
      return validText;
    });
    await handleReadPage(post(), deps);
    const levels = generate.mock.calls.map((c) => [c[0].model, c[0].thinking]);
    expect(levels).toEqual([
      [M1, "MINIMAL"],
      [M2, "MINIMAL"],
      [M3, "LOW"],
    ]);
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
          const body = JSON.parse(text) as { reason: string; model: string; tried: string[][] };
          const reasonRe = /^(upstream_[1-5]\d\d|upstream_error|model_unavailable|attempt_timeout|timeout)$/;
          expect(body.reason).toMatch(reasonRe);
          expect(READER_MODELS as readonly string[]).toContain(body.model);
          for (const [m, r] of body.tried) {
            expect(READER_MODELS as readonly string[]).toContain(m);
            expect(r).toMatch(reasonRe);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
