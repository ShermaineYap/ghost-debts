import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl font-semibold">Ghost Debts</h1>
      <p className="text-zinc-300">
        Snap a page of your credit notebook. Anything the reader is unsure
        about haunts the page until you confirm it.
      </p>
      <Link
        href="/scan"
        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-violet-500 px-5 py-3 font-medium text-white"
      >
        Snap a page
      </Link>
    </main>
  );
}
