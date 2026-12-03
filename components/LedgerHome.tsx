"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { clearSamplePages, customerPath, customers, isSettled, sortCustomers, type Customer } from "@/lib/ledger";
import { formatRm } from "@/lib/money";
import { browserStore } from "@/lib/storage";
import { Ghost, Tombstone } from "./Ghost";
import { notifyLedgerChanged, useLedger } from "./useLedger";

const link =
  "inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-3 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300";

function Entry({ c }: { c: Customer }) {
  const settled = isSettled(c);
  return (
    <li>
      <Link
        href={customerPath(c.key)}
        className="paper flex min-h-14 items-center justify-between gap-3 py-3 pr-4 pl-8 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
      >
        <span className="min-w-0 break-words text-lg font-semibold">{c.name}</span>
        {settled ? (
          <span className="flex shrink-0 flex-col items-end text-sm">
            <span className="flex items-center gap-1.5 font-semibold">
              <Tombstone size={18} />
              Laid to rest
            </span>
            {c.balanceSen < 0 && <span className="muted text-xs">Paid {formatRm(-c.balanceSen)} ahead</span>}
          </span>
        ) : (
          <span className="shrink-0 text-lg font-bold tabular-nums">{formatRm(c.balanceSen)}</span>
        )}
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
        <section className="paper flex flex-col items-center gap-2 px-6 py-6 text-center">
          <Ghost size={84} bob />
          <h2 className="display text-2xl">Nothing haunts you yet</h2>
          <p className="muted">
            Your ledger is empty. Snap a page of your notebook, or try the sample page to see how it
            works. Nothing is saved until you confirm it.
          </p>
        </section>
      ) : (
        <>
          <section aria-label="Total owed" className="paper py-4 pr-4 pl-8">
            <p className="muted text-sm">Still owed to you</p>
            <p className="display text-4xl">{formatRm(view.totalOwedSen)}</p>
          </section>

          <section aria-labelledby="owing-heading" className="flex flex-col gap-3">
            <h2 id="owing-heading" className="display text-2xl">
              Still owed
            </h2>
            {view.owing.length === 0 ? (
              <p className="flex items-center gap-2 text-zinc-300">
                <Ghost size={32} />
                Nobody owes you anything. Every ghost is laid to rest.
              </p>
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
              <h2 id="rest-heading" className="display flex items-center gap-2 text-2xl">
                <Tombstone size={22} />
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

      <div className="flex flex-col gap-3">
        <Link href="/scan" className={`${link} bg-violet-700 text-white`}>
          Snap a page
        </Link>
        <Link
          href="/scan?sample=1"
          className={`${link} border border-violet-300 text-violet-100`}
        >
          Try a sample page
        </Link>
        <p className="text-center text-sm text-zinc-300">
          Your ledger stays on this phone. The sample is made up and sends nothing anywhere.
        </p>
      </div>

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
