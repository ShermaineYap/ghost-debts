"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { clearSamplePages, customers, isSettled, sortCustomers, type Customer } from "@/lib/ledger";
import { formatRm } from "@/lib/money";
import { browserStore } from "@/lib/storage";
import { notifyLedgerChanged, useLedger } from "./useLedger";

const link =
  "inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-3 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300";

export const customerHref = (c: Pick<Customer, "key">) => `/customer/${encodeURIComponent(c.key)}`;

function Entry({ c }: { c: Customer }) {
  const settled = isSettled(c);
  return (
    <li>
      <Link
        href={customerHref(c)}
        className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-zinc-600 px-4 py-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
      >
        <span className="font-medium">{c.name}</span>
        <span className={settled ? "text-sm text-zinc-300" : "font-semibold"}>
          {!settled
            ? formatRm(c.balanceSen)
            : c.balanceSen < 0
              ? `Paid ${formatRm(-c.balanceSen)} ahead`
              : "Settled"}
        </span>
      </Link>
    </li>
  );
}

export default function LedgerHome() {
  const ledger = useLedger();
  const [message, setMessage] = useState<string | null>(null);

  const view = useMemo(() => {
    if (ledger.status !== "ready") return null;
    const list = sortCustomers(customers(ledger.pages));
    return {
      owing: list.filter((c) => !isSettled(c)),
      settled: list.filter(isSettled),
      totalOwedSen: list.filter((c) => !isSettled(c)).reduce((sum, c) => sum + c.balanceSen, 0),
      hasSamples: ledger.pages.some((p) => p.isSample),
      empty: ledger.pages.length === 0,
    };
  }, [ledger]);

  if (ledger.status === "loading") return <p className="text-zinc-300">Opening your ledger…</p>;

  if (!view) {
    return (
      <p role="alert" className="rounded-lg border border-red-300 p-3 text-sm text-red-200">
        Your ledger could not be read on this phone, so it is not shown. Nothing has been changed.
      </p>
    );
  }

  function clearSamples() {
    if (!window.confirm("Remove the sample pages? Your own pages stay.")) return;
    const result = clearSamplePages(browserStore());
    if (result.ok) {
      setMessage(null);
      notifyLedgerChanged();
    } else {
      setMessage("Nothing was cleared. Your phone would not update the ledger.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {view.empty ? (
        <section className="flex flex-col gap-2 rounded-xl border border-zinc-600 p-4">
          <h2 className="text-lg font-semibold">Your ledger is empty</h2>
          <p className="text-zinc-300">
            Snap a page of your notebook, or try the sample page to see how it works. Nothing is
            saved until you confirm it.
          </p>
        </section>
      ) : (
        <>
          <section aria-label="Total owed" className="rounded-xl border border-zinc-600 p-4">
            <p className="text-sm text-zinc-300">Still owed to you</p>
            <p className="text-2xl font-semibold">{formatRm(view.totalOwedSen)}</p>
          </section>

          <section aria-labelledby="owing-heading" className="flex flex-col gap-3">
            <h2 id="owing-heading" className="text-lg font-semibold">
              Still owed
            </h2>
            {view.owing.length === 0 ? (
              <p className="text-zinc-300">Nobody owes you anything. Every ghost is laid to rest.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {view.owing.map((c) => (
                  <Entry key={c.key} c={c} />
                ))}
              </ul>
            )}
          </section>

          {view.settled.length > 0 && (
            <section aria-labelledby="rest-heading" className="flex flex-col gap-3">
              <h2 id="rest-heading" className="text-lg font-semibold">
                Laid to rest
              </h2>
              <ul className="flex flex-col gap-3">
                {view.settled.map((c) => (
                  <Entry key={c.key} c={c} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <Link href="/scan" className={`${link} bg-violet-500 text-white`}>
        Snap a page
      </Link>

      {view.hasSamples && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={clearSamples}
            className={`${link} border border-zinc-500`}
          >
            Clear sample pages
          </button>
          {message && (
            <p role="alert" className="text-sm text-red-300">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
