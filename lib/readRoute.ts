import { MAX_BYTES } from "./image";
import {
  createGeminiClient,
  ReaderError,
  readPageWithModel,
  type ReaderClient,
} from "./reader";
import { readingSchema } from "./schema";

export const READ_TIMEOUT_MS = 45_000;

export interface ReadRouteDeps {
  apiKey: string | undefined;
  createClient: (apiKey: string) => ReaderClient;
  timeoutMs: number;
}

export const defaultDeps = (): ReadRouteDeps => ({
  apiKey: process.env.GEMINI_API_KEY,
  createClient: createGeminiClient,
  timeoutMs: READ_TIMEOUT_MS,
});

function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...extra },
  });
}

const fail = (error: string, status: number) => json({ error }, status);

/**
 * Handles a read request. Stateless: nothing from the image or the model
 * output is logged, stored or cached.
 */
export async function handleReadPage(
  request: Request,
  deps: ReadRouteDeps = defaultDeps(),
): Promise<Response> {
  if (!deps.apiKey) return fail("reader_unavailable", 503);

  const type = request.headers.get("content-type")?.split(";")[0].trim();
  if (type !== "image/jpeg") return fail("bad_request", 400);

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) return fail("too_large", 413);

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await request.arrayBuffer());
  } catch {
    return fail("bad_request", 400);
  }
  if (bytes.byteLength === 0) return fail("bad_request", 400);
  if (bytes.byteLength > MAX_BYTES) return fail("too_large", 413);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs);
  let text: string | undefined;
  let model: string;
  try {
    const aborted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener("abort", () => reject(new Error("timeout")));
    });
    ({ text, model } = await Promise.race([
      readPageWithModel(bytes, deps.createClient(deps.apiKey), controller.signal),
      aborted,
    ]));
  } catch (err) {
    // Diagnostic is built only from a status code and a model id from our own chain.
    if (err instanceof ReaderError) {
      return json(
        { error: "reader_failed", reason: err.reason, ...(err.model && { model: err.model }) },
        502,
      );
    }
    return json(
      { error: "reader_failed", reason: controller.signal.aborted ? "timeout" : "upstream_error" },
      502,
    );
  } finally {
    clearTimeout(timer);
  }

  let data: unknown;
  try {
    data = JSON.parse(text ?? "");
  } catch {
    return fail("bad_reading", 502);
  }
  const parsed = readingSchema.safeParse(data);
  if (!parsed.success) return fail("bad_reading", 502);
  return json(parsed.data, 200, { "x-reader-model": model });
}
