import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isHaunted } from "@/lib/haunt";
import { readingSchema } from "@/lib/schema";

const dir = new URL("../public/samples/", import.meta.url);
const reading = readingSchema.parse(
  JSON.parse(readFileSync(new URL("sample-page-1.json", dir), "utf8")),
);

describe("sample page", () => {
  it("parses with the reading schema", () => {
    expect(readingSchema.safeParse(reading).success).toBe(true);
  });

  it("has at least 8 rows, a payment and a written total", () => {
    expect(reading.rows.length).toBeGreaterThanOrEqual(8);
    expect(reading.rows.some((r) => r.isPayment)).toBe(true);
    expect(reading.pageTotalSen).not.toBeNull();
  });

  it("has at least 3 haunted cells, both name and amount", () => {
    const names = reading.rows.filter((r) => isHaunted(r.nameConfidence)).length;
    const amounts = reading.rows.filter((r) => isHaunted(r.amountConfidence)).length;
    expect(names + amounts).toBeGreaterThanOrEqual(3);
    expect(names).toBeGreaterThanOrEqual(1);
    expect(amounts).toBeGreaterThanOrEqual(1);
  });

  it("has an image file next to the reading", () => {
    const svg = readFileSync(new URL("sample-page-1.svg", dir), "utf8");
    expect(svg).toContain("<svg");
    for (const row of reading.rows) expect(svg).toContain(row.customerName);
  });
});
