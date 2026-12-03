import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { applyPage, balanceOf, customers, isSettled, nameKey, sortCustomers } from "@/lib/ledger";
import type { StoredPage, StoredRow } from "@/lib/schema";

// A small pool of names, with case and spacing variants, so customers repeat.
const BASES = ["Kak Lina", "Pak Hamid", "Auntie Mei", "Abang Roslan", "Cikgu Salmah"];
const variant = fc.tuple(
  fc.constantFrom(...BASES),
  fc.constantFrom<(s: string) => string>(
    (s) => s,
    (s) => s.toUpperCase(),
    (s) => s.toLowerCase(),
    (s) => ` ${s}  `,
    (s) => s.replace(/ /g, "   "),
    (s) => s.replace(/ /g, ""),
  ),
).map(([base, f]) => f(base));

const rowArb = (id: number): fc.Arbitrary<StoredRow> =>
  fc.record({
    id: fc.constant(`r${id}`),
    date: fc.option(fc.constantFrom("1/12", "2/12", "3/12"), { nil: null }),
    customerName: fc.oneof(variant, fc.string({ minLength: 1, maxLength: 8 }).filter((s) => s.trim() !== "")),
    item: fc.option(fc.constantFrom("gula", "telur", "roti"), { nil: null }),
    amountSen: fc.integer({ min: 0, max: 1_000_000_000 }),
    isPayment: fc.boolean(),
  });

const pageArb = (n: number): fc.Arbitrary<StoredPage> =>
  fc.record({
    pageId: fc.constant(`p${n}`),
    savedAt: fc.constant("2026-12-03T00:00:00.000Z"),
    isSample: fc.boolean(),
    rows: fc.integer({ min: 0, max: 8 }).chain((len) =>
      fc.tuple(...Array.from({ length: len }, (_, i) => rowArb(n * 100 + i))),
    ),
  });

export const pagesArb: fc.Arbitrary<StoredPage[]> = fc
  .integer({ min: 0, max: 5 })
  .chain((len) => fc.tuple(...Array.from({ length: len }, (_, i) => pageArb(i))));

const net = (rows: readonly StoredRow[]) =>
  rows.reduce((sum, r) => sum + (r.isPayment ? -r.amountSen : r.amountSen), 0);

describe("nameKey", () => {
  it("is idempotent for any text", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (name) => {
        expect(nameKey(nameKey(name))).toBe(nameKey(name));
      }),
      { numRuns: 2000 },
    );
  });

  it("ignores case and whitespace for any text", () => {
    const word = fc.string({ minLength: 1, maxLength: 6, unit: "grapheme" }).filter((w) => !/\s/u.test(w.normalize("NFKC")));
    const words = fc.array(word, { minLength: 1, maxLength: 4 });
    fc.assert(
      fc.property(
        words,
        fc.constantFrom(" ", "  ", "\t", "\n ", "\u00a0", "\u3000", ""),
        fc.constantFrom<(s: string) => string>((s) => s, (s) => s.toUpperCase(), (s) => s.toLowerCase()),
        (parts, sep, casing) => {
          const plain = parts.join(" ");
          const variant = ` ${casing(parts.join(sep))} `;
          expect(nameKey(variant)).toBe(nameKey(plain));
        },
      ),
      { numRuns: 3000 },
    );
  });

  it("keeps different names apart", () => {
    expect(nameKey("Kak Lina")).toBe(nameKey("  kak   LINA "));
    expect(nameKey("Kak Lina")).toBe(nameKey("KAKLINA"));
    expect(nameKey("Kak Lina")).not.toBe(nameKey("Kak Lena"));
  });

  it("groups rows that differ only in case and spacing into one customer", () => {
    const page: StoredPage = {
      pageId: "p",
      savedAt: "x",
      isSample: false,
      rows: [
        { id: "1", date: null, customerName: "Kak Lina", item: null, amountSen: 1000, isPayment: false },
        { id: "2", date: null, customerName: " kak  lina ", item: null, amountSen: 400, isPayment: true },
        { id: "3", date: null, customerName: "Pak Hamid", item: null, amountSen: 100, isPayment: false },
      ],
    };
    const list = customers([page]);
    expect(list.map((c) => [c.name, c.balanceSen])).toEqual([["Kak Lina", 600], ["Pak Hamid", 100]]);
  });
});

describe("balance", () => {
  it("equals the sum of the customer's debts minus the sum of their payments", () => {
    fc.assert(
      fc.property(pagesArb, (pages) => {
        for (const c of customers(pages)) {
          const mine = pages.flatMap((p) => p.rows).filter((r) => nameKey(r.customerName) === c.key);
          const debts = mine.filter((r) => !r.isPayment).reduce((s, r) => s + r.amountSen, 0);
          const payments = mine.filter((r) => r.isPayment).reduce((s, r) => s + r.amountSen, 0);
          expect(balanceOf(pages, c.key)).toBe(debts - payments);
          expect(c.balanceSen).toBe(debts - payments);
          expect(c.debtSen).toBe(debts);
          expect(c.paidSen).toBe(payments);
          expect(Number.isSafeInteger(c.balanceSen)).toBe(true);
        }
      }),
    );
  });

  it("sums over all customers to the net of every row", () => {
    fc.assert(
      fc.property(pagesArb, (pages) => {
        const total = customers(pages).reduce((s, c) => s + c.balanceSen, 0);
        expect(total).toBe(net(pages.flatMap((p) => p.rows)));
      }),
    );
  });

  it("is 0 for a customer with no rows", () => {
    expect(balanceOf([], "nobody")).toBe(0);
  });
});

describe("applyPage", () => {
  it("never changes the balance of a customer who is not on the page", () => {
    fc.assert(
      fc.property(pagesArb, pageArb(99), (pages, page) => {
        const before = customers(pages);
        const onPage = new Set(page.rows.map((r) => nameKey(r.customerName)));
        const after = applyPage(pages, page);
        for (const c of before) {
          if (!onPage.has(c.key)) expect(balanceOf(after, c.key)).toBe(c.balanceSen);
        }
        const afterByKey = new Map(customers(after).map((c) => [c.key, c]));
        for (const c of before) {
          if (!onPage.has(c.key)) expect(afterByKey.get(c.key)?.balanceSen).toBe(c.balanceSen);
        }
      }),
    );
  });

  it("changes each customer on the page by exactly their net on that page", () => {
    fc.assert(
      fc.property(pagesArb, pageArb(99), (pages, page) => {
        const after = applyPage(pages, page);
        const keys = new Set(page.rows.map((r) => nameKey(r.customerName)));
        for (const key of keys) {
          const pageNet = net(page.rows.filter((r) => nameKey(r.customerName) === key));
          expect(balanceOf(after, key)).toBe(balanceOf(pages, key) + pageNet);
        }
        const expected = new Set([...customers(pages).map((c) => c.key), ...keys]);
        expect(new Set(customers(after).map((c) => c.key))).toEqual(expected);
      }),
    );
  });

  it("does not modify its inputs", () => {
    fc.assert(
      fc.property(pagesArb, pageArb(99), (pages, page) => {
        const snapshot = JSON.stringify([pages, page]);
        applyPage(pages, page);
        expect(JSON.stringify([pages, page])).toBe(snapshot);
      }),
    );
  });
});

describe("sortCustomers", () => {
  it("lists owing customers by falling balance, then settled customers", () => {
    fc.assert(
      fc.property(pagesArb, (pages) => {
        const sorted = sortCustomers(customers(pages));
        const firstSettled = sorted.findIndex(isSettled);
        const owing = firstSettled === -1 ? sorted : sorted.slice(0, firstSettled);
        const settled = firstSettled === -1 ? [] : sorted.slice(firstSettled);
        expect(owing.every((c) => c.balanceSen > 0)).toBe(true);
        expect(settled.every(isSettled)).toBe(true);
        for (let i = 1; i < owing.length; i++) {
          expect(owing[i - 1].balanceSen).toBeGreaterThanOrEqual(owing[i].balanceSen);
        }
        expect(sorted).toHaveLength(customers(pages).length);
      }),
    );
  });
});
