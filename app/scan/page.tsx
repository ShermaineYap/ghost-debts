import Link from "next/link";
import ScanFlow from "@/components/ScanFlow";

export default function ScanPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6">
      <Link href="/" className="inline-flex min-h-11 items-center text-violet-200 underline">
        &larr; Home
      </Link>
      <h1 className="text-2xl font-semibold">Snap a page</h1>
      <ScanFlow />
    </main>
  );
}
