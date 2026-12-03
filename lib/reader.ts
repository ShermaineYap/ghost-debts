import { GoogleGenAI, Type, type Schema } from "@google/genai";

/** Current Gemini Flash model in @google/genai 3.7. Change here only. */
export const READER_MODEL = "gemini-3.8-flash";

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

export const modelResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    rows: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          date: { type: Type.STRING, nullable: true },
          customerName: { type: Type.STRING },
          item: { type: Type.STRING, nullable: true },
          amountSen: { type: Type.INTEGER },
          isPayment: { type: Type.BOOLEAN },
          nameConfidence: { type: Type.NUMBER },
          amountConfidence: { type: Type.NUMBER },
        },
        required: [
          "date",
          "customerName",
          "item",
          "amountSen",
          "isPayment",
          "nameConfidence",
          "amountConfidence",
        ],
        propertyOrdering: [
          "date",
          "customerName",
          "item",
          "amountSen",
          "isPayment",
          "nameConfidence",
          "amountConfidence",
        ],
      },
    },
    pageTotalSen: { type: Type.INTEGER, nullable: true },
  },
  required: ["rows", "pageTotalSen"],
  propertyOrdering: ["rows", "pageTotalSen"],
};

export interface ReadRequest {
  model: string;
  prompt: string;
  imageBase64: string;
  mimeType: string;
  schema: Schema;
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
          responseSchema: req.schema,
          temperature: 0,
          abortSignal: req.signal,
        },
      });
      return response.text;
    },
  };
}

/** Asks the model to read the page and returns its raw JSON text. */
export function readPage(
  bytes: Uint8Array,
  client: ReaderClient,
  signal: AbortSignal,
  mimeType = "image/jpeg",
): Promise<string | undefined> {
  return client.generateText({
    model: READER_MODEL,
    prompt: PROMPT,
    imageBase64: Buffer.from(bytes).toString("base64"),
    mimeType,
    schema: modelResponseSchema,
    signal,
  });
}
