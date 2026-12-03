import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { targetSize } from "@/lib/image";

describe("targetSize", () => {
  const dim = fc.integer({ min: 1, max: 20000 });

  it("keeps the long side at most 1600, never enlarges, keeps aspect within 1 px", () => {
    fc.assert(
      fc.property(dim, dim, (w, h) => {
        const t = targetSize(w, h);
        expect(Math.max(t.width, t.height)).toBeLessThanOrEqual(1600);
        expect(Math.min(t.width, t.height)).toBeGreaterThanOrEqual(1);
        expect(t.width).toBeLessThanOrEqual(w);
        expect(t.height).toBeLessThanOrEqual(h);
        const long = Math.max(w, h);
        const scale = Math.min(1, 1600 / long);
        expect(Math.abs(t.width - w * scale)).toBeLessThanOrEqual(1);
        expect(Math.abs(t.height - h * scale)).toBeLessThanOrEqual(1);
      }),
      { numRuns: 1000 },
    );
  });

  it("returns the source size when it is already small enough", () => {
    expect(targetSize(1600, 1200)).toEqual({ width: 1600, height: 1200 });
    expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("scales a large photo", () => {
    expect(targetSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(targetSize(3000, 4000)).toEqual({ width: 1200, height: 1600 });
  });
});
