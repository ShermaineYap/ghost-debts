import Link from "next/link";
import { Suspense } from "react";
import { Ghost } from "@/components/Ghost";
import ScanFlow from "@/components/ScanFlow";

export default function ScanPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6">
      <Link href="/" className="inline-flex min-h-11 items-center text-violet-200 underline">
        &larr; Home
      </Link>
      <h1 className="display flex items-center gap-2 text-3xl">
        <Ghost size={36} />
        Snap a page
      </h1>
      <Suspense fallback={<p className="text-zinc-300">Opening…</p>}>
        <ScanFlow />
      </Suspense>
    </main>
  );
}
