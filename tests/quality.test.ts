import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  MIN_CONTRAST,
  MIN_LONG_SIDE,
  rgbaToGray,
  scoreQuality,
} from "@/lib/quality";

/** A page-like test image: light paper with dark horizontal strokes and vertical ticks. */
function sharpPage(w: number, h: number): Uint8Array {
  const g = new Uint8Array(w * h).fill(230);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (y % 12 < 2 && x % 40 < 30) g[y * w + x] = 30;
      if (x % 37 === 0) g[y * w + x] = 60;
    }
  }
  return g;
}

function blur(g: Uint8Array, w: number, h: number): Uint8Array {
  let src = g;
  for (let pass = 0; pass < 40; pass++) {
    const out = new Uint8Array(src);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        out[i] = Math.round((src[i] + src[i - 1] + src[i + 1] + src[i - w] + src[i + w]) / 5);
      }
    src = out;
  }
  return src;
}

describe("scoreQuality", () => {
  it("accepts a sharp, high-contrast, large page", () => {
    const q = scoreQuality(sharpPage(1100, 1100), 1100, 1100);
    expect(q.poor).toBe(false);
    expect(q.reasons).toEqual([]);
  });

  it("marks a flat gray image as poor", () => {
    const q = scoreQuality(new Uint8Array(1100 * 1100).fill(128), 1100, 1100);
    expect(q.poor).toBe(true);
    expect(q.reasons).toContain("blurry");
    expect(q.reasons).toContain("low_contrast");
  });

  it("marks a blurred copy as blurry", () => {
    const sharp = sharpPage(1100, 1100);
    const q = scoreQuality(blur(sharp, 1100, 1100), 1100, 1100);
    expect(q.reasons).toContain("blurry");
    expect(q.sharpness).toBeLessThan(scoreQuality(sharp, 1100, 1100).sharpness);
  });

  it("marks a small image as low resolution", () => {
    const q = scoreQuality(sharpPage(400, 600), 400, 600);
    expect(q.reasons).toEqual(["low_resolution"]);
  });

  it("marks a dim, washed-out copy as low contrast", () => {
    const g = sharpPage(1100, 1100).map((v) => 100 + Math.round(v * 0.3));
    const q = scoreQuality(g, 1100, 1100);
    expect(q.contrast).toBeLessThan(MIN_CONTRAST);
    expect(q.reasons).toContain("low_contrast");
  });

  it("treats invalid input as poor", () => {
    expect(scoreQuality(new Uint8Array(5), 2, 2).poor).toBe(true);
    expect(scoreQuality(new Uint8Array(0), 0, 0).poor).toBe(true);
    expect(scoreQuality(new Uint8Array(4), 2, 2).poor).toBe(true);
  });

  it("is deterministic, and poor always comes with a reason", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 3, max: 40 }),
        fc.integer({ min: 3, max: 40 }),
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        (w, h, seed) => {
          const g = new Uint8Array(w * h).map((_, i) => (i * 2654435761 + seed) % 256);
          const a = scoreQuality(g, w, h);
          expect(scoreQuality(g, w, h)).toEqual(a);
          expect(a.poor).toBe(a.reasons.length > 0);
          expect(a.longSide).toBe(Math.max(w, h));
          if (Math.max(w, h) < MIN_LONG_SIDE) expect(a.reasons).toContain("low_resolution");
        },
      ),
    );
  });
});

describe("rgbaToGray", () => {
  it("converts RGBA to luma and ignores alpha", () => {
    const g = rgbaToGray([255, 255, 255, 0, 0, 0, 0, 255, 255, 0, 0, 255]);
    expect(Array.from(g)).toEqual([255, 0, 76]);
  });
});
