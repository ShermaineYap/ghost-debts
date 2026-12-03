import { GoogleGenAI } from "@google/genai";

/**
 * Models tried in order. A later model is used only when the earlier one is
 * rejected for access, quota or availability reasons (see shouldFallBack).
 */
export const READER_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-2.5-flash",
] as const;

/** The preferred model. Change the chain above only. */
export const READER_MODEL = READER_MODELS[0];

export const PROMPT = `You are reading one photographed page of a handwritten credit notebook from a small Malaysian shop (buku 555). Names and items may be in Malay, English or Chinese.

Return one row for every written line of the page, in page order:
- date: the date written for that line as it appears (for example "3/12"), or null if none.
- customerName: the customer's name as written.
- item: what was bought or what the line is for, or null if not written.
- amountSen: the amount in ringgit converted to an integer number of sen (RM 12.50 is 1250). Never use decimals.
- isPayment: true when the line records a payment received from the customer (for example "bayar", "paid", "settle"), false when it records a debt.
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
          abortSignal: req.signal,
        },
      });
      return response.text;
    },
  };
}

/** HTTP statuses that mean "this model is not usable for this key", so try the next. */
const FALLBACK_STATUSES = new Set([400, 403, 404, 429]);

/** Transient server-side statuses: retry the same model once, then move on. */
const TRANSIENT_STATUSES = new Set([500, 502, 503, 504]);

/** Pause before the single same-model retry. */
export const RETRY_DELAY_MS = 600;

/** Error carrying only a short, safe description: never message text, bytes or the key. */
export class ReaderError extends Error {
  constructor(
    readonly reason: string,
    readonly model: string | undefined,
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

export function isTransient(err: unknown): boolean {
  const status = statusOf(err);
  return status !== undefined && TRANSIENT_STATUSES.has(status);
}

export function shouldFallBack(err: unknown): boolean {
  const status = statusOf(err);
  if (status !== undefined) return FALLBACK_STATUSES.has(status) || TRANSIENT_STATUSES.has(status);
  return looksLikeModelUnavailable(err);
}

/** Short reason built only from an HTTP status, never from message text. */
export function safeReason(err: unknown): string {
  const status = statusOf(err);
  if (status !== undefined) return `upstream_${status}`;
  return looksLikeModelUnavailable(err) ? "model_unavailable" : "upstream_error";
}

/** Resolves after ms, or early when the signal aborts. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(t);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const t = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });
}

export interface ReadResult {
  text: string | undefined;
  model: string;
}

/**
 * Asks the model to read the page, walking the model chain. Throws a
 * ReaderError (safe reason and model id only) when every usable model failed.
 */
export async function readPageWithModel(
  bytes: Uint8Array,
  client: ReaderClient,
  signal: AbortSignal,
  mimeType = "image/jpeg",
  models: readonly string[] = READER_MODELS,
  retryDelayMs = RETRY_DELAY_MS,
): Promise<ReadResult> {
  const imageBase64 = Buffer.from(bytes).toString("base64");
  let last: ReaderError | undefined;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await client.generateText({
          model,
          prompt: PROMPT,
          imageBase64,
          mimeType,
          schema: modelResponseSchema,
          signal,
        });
        return { text, model };
      } catch (err) {
        last = new ReaderError(signal.aborted ? "timeout" : safeReason(err), model);
        if (signal.aborted || !shouldFallBack(err)) throw last;
        // One quick retry on the same model for transient 5xx, then next model.
        if (attempt === 0 && isTransient(err)) {
          await sleep(retryDelayMs, signal);
          if (signal.aborted) throw new ReaderError("timeout", model);
          continue;
        }
        break;
      }
    }
  }
  throw last ?? new ReaderError("no_model", undefined);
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
