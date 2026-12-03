import { GoogleGenAI, ThinkingLevel } from "@google/genai";

/**
 * Models tried in order: older stable ones first, since they are less loaded.
 * A later model is used when the earlier one fails with a status in
 * FALLBACK_STATUSES, or with a per-attempt timeout.
 */
export const READER_MODELS = [
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.5-flash-lite",
] as const;

/** The preferred (first) model. Change the chain above only. */
export const READER_MODEL = READER_MODELS[0];

/** Cap on one model attempt. The route's overall budget still applies. */
export const ATTEMPT_TIMEOUT_MS = 10_000;

export type ReaderThinking = "MINIMAL" | "LOW";

/**
 * Lowest thinking level per model, to cut latency. Gemini 3.8 Flash rejects
 * MINIMAL (LOW is its lowest); the other Gemini 3 models take MINIMAL.
 */
export function thinkingFor(model: string): ReaderThinking {
  return model === "gemini-3.8-flash" ? "LOW" : "MINIMAL";
}

export const PROMPT = `You are reading one photographed page of a handwritten credit notebook from a small Malaysian shop (buku 555). Names and items may be in Malay, English or Chinese.

Return one row for every written line of the page, in page order:
- date: the date written for that line as it appears (for example "3/12"), or null if none.
- customerName: the customer's name as written.
- item: what was bought or what the line is for, or null if not written.
- amountSen: the amount in ringgit converted to an integer number of sen (RM 12.50 is 1250). Never use decimals.
- isPayment: true when the line records a payment received from the customer (for example "bayar", "paid", "settle"), false when it records a debt.
- rawName: the customer's name copied exactly as written, letter by letter. Write "?" in place of any letter you cannot read. Empty string if nothing is written.
- rawAmount: the amount copied exactly as written, with the same punctuation (for example "12.50", "RM 8", "35/-", "12-50"). Write "?" in place of any digit you cannot read. Empty string if nothing is written. amountSen must be this amount converted to sen.
- nameConfidence: a number from 0 to 1 for how sure you are of the name.
- amountConfidence: a number from 0 to 1 for how sure you are of the amount.
Use a lower confidence whenever the handwriting is unclear, a digit could be read two ways, or you are guessing.

pageTotalSen: the total written on the page, in sen, only if a total is actually written. Do not add the rows yourself. Use null if no total is written.

Do not invent rows. If the image is not a notebook page, return an empty rows array and null.`;

/** Standard JSON Schema, sent as `responseJsonSchema` (no OpenAPI-only keywords). */
export type ResponseJsonSchema = Record<string, unknown>;

const FIELD_ORDER = [
  "date",
  "customerName",
  "item",
  "amountSen",
  "isPayment",
  "nameConfidence",
  "amountConfidence",
  "rawName",
  "rawAmount",
];

export const modelResponseSchema: ResponseJsonSchema = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          date: { type: ["string", "null"] },
          customerName: { type: "string" },
          item: { type: ["string", "null"] },
          amountSen: { type: "integer" },
          isPayment: { type: "boolean" },
          nameConfidence: { type: "number" },
          amountConfidence: { type: "number" },
          rawName: { type: "string" },
          rawAmount: { type: "string" },
        },
        required: FIELD_ORDER,
        propertyOrdering: FIELD_ORDER,
      },
    },
    pageTotalSen: { type: ["integer", "null"] },
  },
  required: ["rows", "pageTotalSen"],
  propertyOrdering: ["rows", "pageTotalSen"],
};

export interface ReadRequest {
  model: string;
  prompt: string;
  imageBase64: string;
  mimeType: string;
  schema: ResponseJsonSchema;
  thinking: ReaderThinking;
  signal: AbortSignal;
}

/** The one call the route needs from Gemini. Tests replace it. */
export interface ReaderClient {
  generateText(req: ReadRequest): Promise<string | undefined>;
}

export function createGeminiClient(apiKey: string): ReaderClient {
  const ai = new GoogleGenAI({ apiKey });
  return {
    async generateText(req) {
      const response = await ai.models.generateContent({
        model: req.model,
        contents: [
          {
            role: "user",
            parts: [
              { text: req.prompt },
              { inlineData: { mimeType: req.mimeType, data: req.imageBase64 } },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseJsonSchema: req.schema,
          temperature: 0,
          thinkingConfig: { thinkingLevel: ThinkingLevel[req.thinking] },
          abortSignal: req.signal,
        },
      });
      return response.text;
    },
  };
}

/** HTTP statuses after which the next model is tried (access, quota, availability). */
const FALLBACK_STATUSES = new Set([400, 403, 404, 429, 500, 502, 503, 504]);

export type Tried = Array<[model: string, reason: string]>;

/** Error carrying only safe data: model ids from our chain and short reasons. Never message text, bytes or the key. */
export class ReaderError extends Error {
  constructor(
    readonly reason: string,
    readonly model: string | undefined,
    readonly tried: Tried = [],
  ) {
    super(reason);
    this.name = "ReaderError";
  }
}

function statusOf(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const e = err as { status?: unknown; code?: unknown };
  for (const v of [e.status, e.code]) {
    if (typeof v === "number" && Number.isInteger(v) && v >= 100 && v <= 599) return v;
  }
  return undefined;
}

/** The message is only inspected here for model-not-found style wording, never copied out. */
function looksLikeModelUnavailable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : "";
  return /model[^.]{0,80}(not found|not supported|unavailable|does not exist)|not_found/i.test(msg);
}

export function shouldFallBack(err: unknown): boolean {
  const status = statusOf(err);
  if (status !== undefined) return FALLBACK_STATUSES.has(status);
  return looksLikeModelUnavailable(err);
}

/** Short reason built only from an HTTP status, never from message text. */
export function safeReason(err: unknown): string {
  const status = statusOf(err);
  if (status !== undefined) return `upstream_${status}`;
  return looksLikeModelUnavailable(err) ? "model_unavailable" : "upstream_error";
}

export interface ReadResult {
  text: string | undefined;
  model: string;
}

/**
 * Asks the model to read the page, walking the model chain. Each attempt is
 * capped at attemptTimeoutMs and also ends when the overall signal aborts.
 * Throws a ReaderError (safe reason, last model, tried list) when no model
 * produced text.
 */
export async function readPageWithModel(
  bytes: Uint8Array,
  client: ReaderClient,
  signal: AbortSignal,
  mimeType = "image/jpeg",
  models: readonly string[] = READER_MODELS,
  attemptTimeoutMs = ATTEMPT_TIMEOUT_MS,
): Promise<ReadResult> {
  const imageBase64 = Buffer.from(bytes).toString("base64");
  const tried: Tried = [];
  for (const model of models) {
    if (signal.aborted) throw new ReaderError("timeout", tried.at(-1)?.[0], tried);
    const attempt = new AbortController();
    const onOverall = () => attempt.abort();
    signal.addEventListener("abort", onOverall);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      attempt.abort();
    }, attemptTimeoutMs);
    // Fake or misbehaving clients may ignore the signal, so race it explicitly.
    const stopped = new Promise<never>((_, reject) =>
      attempt.signal.addEventListener("abort", () => reject(new Error("aborted"))),
    );
    stopped.catch(() => {});
    try {
      const text = await Promise.race([
        client.generateText({
          model,
          prompt: PROMPT,
          imageBase64,
          mimeType,
          schema: modelResponseSchema,
          thinking: thinkingFor(model),
          signal: attempt.signal,
        }),
        stopped,
      ]);
      return { text, model };
    } catch (err) {
      const reason = signal.aborted ? "timeout" : timedOut ? "attempt_timeout" : safeReason(err);
      tried.push([model, reason]);
      if (signal.aborted) throw new ReaderError("timeout", model, tried);
      if (!timedOut && !shouldFallBack(err)) throw new ReaderError(reason, model, tried);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onOverall);
    }
  }
  const [model, reason] = tried.at(-1) ?? [undefined, "no_model"];
  throw new ReaderError(reason, model, tried);
}

/** Raw JSON text only. */
export async function readPage(
  bytes: Uint8Array,
  client: ReaderClient,
  signal: AbortSignal,
  mimeType = "image/jpeg",
): Promise<string | undefined> {
  return (await readPageWithModel(bytes, client, signal, mimeType)).text;
}
