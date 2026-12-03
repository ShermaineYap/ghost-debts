import { MESSAGES } from "./clientRead";
import { readingSchema, type Reading } from "./schema";

export const SAMPLE_IMAGE_URL = "/samples/sample-page-1.svg";
export const SAMPLE_READING_URL = "/samples/sample-page-1.json";
export const SAMPLE_IMAGE_ALT =
  "A made-up sample notebook page with invented customer names";

export type SampleOutcome =
  | { ok: true; reading: Reading; imageUrl: string; imageAlt: string }
  | { ok: false; message: string };

/**
 * Demo mode. Fetches only the two static files under /samples/. No model call,
 * no route call, and it does not touch the daily read counter.
 */
export async function loadSample(fetchFn: typeof fetch = fetch): Promise<SampleOutcome> {
  try {
    const [readingRes, imageRes] = await Promise.all([
      fetchFn(SAMPLE_READING_URL),
      fetchFn(SAMPLE_IMAGE_URL),
    ]);
    if (!readingRes.ok || !imageRes.ok) return { ok: false, message: MESSAGES.sampleFailed };
    const parsed = readingSchema.safeParse(await readingRes.json());
    if (!parsed.success) return { ok: false, message: MESSAGES.sampleFailed };
    return {
      ok: true,
      reading: parsed.data,
      imageUrl: SAMPLE_IMAGE_URL,
      imageAlt: SAMPLE_IMAGE_ALT,
    };
  } catch {
    return { ok: false, message: MESSAGES.sampleFailed };
  }
}
