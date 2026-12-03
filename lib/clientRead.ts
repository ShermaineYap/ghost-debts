import { ACCEPTED_TYPES, MAX_BYTES, targetSize } from "./image";
import { rgbaToGray, scoreQuality, type PageQuality } from "./quality";
import { liveReadingSchema, type Reading } from "./schema";

/** Messages shown to the owner, keyed by what went wrong. */
export const MESSAGES = {
  badType: "Please choose a JPEG, PNG or WebP photo.",
  tooBig: "That photo is over 5 MB. Try a smaller one, or take it again.",
  decode: "That photo could not be opened. Please choose another.",
  unavailable: "The reader is not available right now. You can try a sample page.",
  badRequest: "That photo could not be used. Try another.",
  failed: "The reader had a problem. Please try again.",
  badReading: "The reader gave an answer we could not trust. Please try again.",
  noRows: "No entries were found on that photo. Try again with the page flat and well lit.",
  sampleFailed: "The sample page could not be loaded. Please try again.",
} as const;

/** Check a chosen file before doing anything with it. Returns a message or null. */
export function checkFile(file: { type: string; size: number }): string | null {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) return MESSAGES.badType;
  if (file.size > MAX_BYTES) return MESSAGES.tooBig;
  return null;
}

export interface ResizedPhoto {
  blob: Blob;
  /** Null when the check could not run. Unknown is not treated as poor. */
  quality: PageQuality | null;
}

/**
 * Scale the photo to at most 1600 px on the long side, score its quality from
 * the canvas pixels, and re-encode as JPEG.
 */
export async function resizeImage(file: Blob): Promise<ResizedPhoto> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = targetSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(bitmap, 0, 0, width, height);
    let quality: PageQuality | null = null;
    try {
      quality = scoreQuality(rgbaToGray(ctx.getImageData(0, 0, width, height).data), width, height);
    } catch {
      quality = null;
    }
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("encode failed"))),
        "image/jpeg",
        0.85,
      );
    });
    return { blob, quality };
  } finally {
    bitmap.close();
  }
}

export type ReadOutcome =
  | { ok: true; reading: Reading }
  | { ok: false; message: string };

function messageForError(code: unknown): string {
  switch (code) {
    case "reader_unavailable":
      return MESSAGES.unavailable;
    case "bad_request":
      return MESSAGES.badRequest;
    case "too_large":
      return MESSAGES.tooBig;
    case "bad_reading":
      return MESSAGES.badReading;
    default:
      return MESSAGES.failed;
  }
}

/** Send the resized photo to the read route and validate what comes back. */
export async function readLive(
  blob: Blob,
  fetchFn: typeof fetch = fetch,
): Promise<ReadOutcome> {
  let res: Response;
  try {
    res = await fetchFn("/api/read-page", {
      method: "POST",
      headers: { "Content-Type": "image/jpeg" },
      body: blob,
    });
  } catch {
    return { ok: false, message: MESSAGES.failed };
  }
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return { ok: false, message: MESSAGES.failed };
  }
  if (!res.ok) {
    const code = (data as { error?: unknown } | null)?.error;
    return { ok: false, message: messageForError(code) };
  }
  const parsed = liveReadingSchema.safeParse(data);
  if (!parsed.success) return { ok: false, message: MESSAGES.badReading };
  if (parsed.data.rows.length === 0) return { ok: false, message: MESSAGES.noRows };
  return { ok: true, reading: parsed.data };
}
