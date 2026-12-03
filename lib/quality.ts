/**
 * Photo quality check. Pure: grayscale pixels in, verdict out.
 *
 * The model's own confidence is not a reliable warning on a bad photo, so the
 * app also judges the photo itself, on the device, with no extra model call.
 * Thresholds come from the synthetic study set (see the silent-misreads spec)
 * and need re-checking on real notebook photos.
 */

/** Variance of the Laplacian below this means a blurry photo. Scales with resolution. */
export const MIN_SHARPNESS = 30;
/** Gray-level spread (99th minus 1st percentile, 0 to 255) below this means a dim or washed-out photo. */
export const MIN_CONTRAST = 140;
/** Long side in px below this means too little detail for handwriting. */
export const MIN_LONG_SIDE = 1000;

export type QualityReason = "blurry" | "low_contrast" | "low_resolution";

export interface PageQuality {
  sharpness: number;
  contrast: number;
  longSide: number;
  poor: boolean;
  /** Which measures failed. Never empty when `poor` is true. */
  reasons: QualityReason[];
}

/** Rec. 601 luma from RGBA bytes (canvas ImageData order). Alpha is ignored. */
export function rgbaToGray(rgba: ArrayLike<number>): Uint8Array {
  const n = Math.floor(rgba.length / 4);
  const gray = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    gray[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  }
  return gray;
}

function laplacianVariance(g: ArrayLike<number>, w: number, h: number): number {
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = g[i - 1] + g[i + 1] + g[i - w] + g[i + w] - 4 * g[i];
      sum += l;
      sumSq += l * l;
      n++;
    }
  }
  const mean = sum / n;
  return Math.max(0, sumSq / n - mean * mean);
}

function percentileSpread(g: ArrayLike<number>, lowP: number, highP: number): number {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < g.length; i++) hist[Math.min(255, Math.max(0, Math.round(g[i])))]++;
  const at = (p: number) => {
    const target = p * (g.length - 1);
    let seen = 0;
    for (let v = 0; v < 256; v++) {
      seen += hist[v];
      if (seen > target) return v;
    }
    return 255;
  };
  return at(highP) - at(lowP);
}

/** Score a grayscale photo (one byte per pixel, row-major). Invalid input counts as poor. */
export function scoreQuality(gray: ArrayLike<number>, width: number, height: number): PageQuality {
  const longSide = Math.max(width, height);
  const valid =
    Number.isInteger(width) && Number.isInteger(height) && width >= 3 && height >= 3 &&
    gray.length === width * height;
  if (!valid) {
    return { sharpness: 0, contrast: 0, longSide: Number.isFinite(longSide) ? longSide : 0, poor: true, reasons: ["blurry"] };
  }
  const sharpness = laplacianVariance(gray, width, height);
  const contrast = percentileSpread(gray, 0.01, 0.99);
  const reasons: QualityReason[] = [];
  if (sharpness < MIN_SHARPNESS) reasons.push("blurry");
  if (contrast < MIN_CONTRAST) reasons.push("low_contrast");
  if (longSide < MIN_LONG_SIDE) reasons.push("low_resolution");
  return { sharpness, contrast, longSide, poor: reasons.length > 0, reasons };
}
