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

  it.each([500, 503, 401])("does not move on after a %i", async (status) => {
    const { deps, generate } = setup(async () => {
      throw httpError(status);
    });
    const res = await handleReadPage(post(), deps);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: "reader_failed",
      reason: `upstream_${status}`,
      model: M1,
    });
    expect(modelsCalled(generate)).toEqual([M1]);
  });

  it("reports the last model and status when the whole chain fails", async () => {
    const { deps, generate } = setup(async (m) => {
      throw httpError(m === M3 ? 429 : 403);
    });
    const res = await handleReadPage(post(), deps);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "reader_failed", reason: "upstream_429", model: M3 });
    expect(res.headers.get("x-reader-model")).toBeNull();
    expect(modelsCalled(generate)).toEqual([M1, M2, M3]);
  });

  it("a bad reading from a working model does not trigger fallback", async () => {
    const { deps, generate } = setup(async () => "not json");
    const res = await handleReadPage(post(), deps);
    expect(await res.json()).toEqual({ error: "bad_reading" });
    expect(modelsCalled(generate)).toEqual([M1]);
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
