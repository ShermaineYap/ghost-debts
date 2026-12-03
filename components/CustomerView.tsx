"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { customers, decodeCustomerId, isSettled, nameKey } from "@/lib/ledger";
import { formatRm, formatSignedRm } from "@/lib/money";
import { Tombstone } from "./Ghost";
import RemindPanel from "./RemindPanel";
import { useLedger } from "./useLedger";

const linkClass =
  "inline-flex min-h-11 items-center text-violet-200 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300";
const buttonClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-5 py-3 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300";

function Message({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Link href="/" className={linkClass}>
        &larr; Home
      </Link>
      <p className="rounded-lg border border-zinc-600 p-3">{children}</p>
    </>
  );
}

export default function CustomerView() {
  const params = useParams<{ id: string }>();
  const ledger = useLedger();
  const [reminding, setReminding] = useState(false);
  const key = nameKey(decodeCustomerId(params.id ?? ""));

  const found = useMemo(() => {
    if (ledger.status !== "ready") return null;
    const customer = customers(ledger.pages).find((c) => c.key === key);
    if (!customer) return null;
    // Newest saved page first; rows keep their order inside a page.
    const history = [...ledger.pages]
      .reverse()
      .flatMap((page) =>
        page.rows
          .filter((r) => nameKey(r.customerName) === key)
          .map((row) => ({ row, savedAt: page.savedAt, isSample: page.isSample, pageId: page.pageId })),
      );
    return { customer, history };
  }, [ledger, key]);

  if (ledger.status === "loading") return <p className="text-zinc-300">Opening…</p>;
  if (ledger.status === "unavailable") {
    return <Message>Your ledger could not be read on this phone, so this page cannot be shown.</Message>;
  }
  if (!found) return <Message>We could not find that customer in your ledger.</Message>;

  const { customer, history } = found;
  const settled = isSettled(customer);

  return (
    <>
      <Link href="/" className={linkClass}>
        &larr; Home
      </Link>

      <header className="flex flex-col gap-1">
        <h1 className="display text-3xl">{customer.name}</h1>
        <p className="display text-4xl" aria-label="Balance">
          {formatSignedRm(customer.balanceSen)}
        </p>
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-zinc-300">
          {settled && <Tombstone size={16} />}
          {settled
            ? customer.balanceSen < 0
              ? "Laid to rest. Paid ahead."
              : "Laid to rest. Nothing owed."
            : "Still owed"}
          {" · "}Debts {formatRm(customer.debtSen)} · Paid {formatRm(customer.paidSen)}
        </p>
      </header>

      {!settled && !reminding && (
        <button type="button" onClick={() => setReminding(true)} className={`${buttonClass} bg-violet-700 text-white`}>
          Remind
        </button>
      )}
      {!settled && reminding && (
        <RemindPanel name={customer.name} balanceSen={customer.balanceSen} onClose={() => setReminding(false)} />
      )}

      <section aria-labelledby="history-heading" className="flex flex-col gap-3">
        <h2 id="history-heading" className="display text-2xl">
          History
        </h2>
        <ul className="flex flex-col gap-2">
          {history.map(({ row, isSample, pageId }) => (
            <li
              key={`${pageId}:${row.id}`}
              className="paper flex min-h-14 items-center justify-between gap-3 py-2 pr-3 pl-8"
            >
              <span className="flex flex-col text-sm">
                <span>{row.date ?? "No date"}</span>
                <span className="muted">
                  {row.item ?? "No item"}
                  {isSample ? " · Sample" : ""}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className="font-medium">{formatRm(row.amountSen)}</span>
                <span
                  className={`rounded px-2 py-1 text-xs font-bold ${
                    row.isPayment ? "bg-[#14532d] text-white" : "bg-[#231a10] text-[#efe4c8]"
                  }`}
                >
                  {row.isPayment ? "Paid" : "Owed"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
