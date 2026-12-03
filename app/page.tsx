import { Ghost } from "@/components/Ghost";
import LedgerHome from "@/components/LedgerHome";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6">
      <header className="flex items-center gap-3">
        <Ghost size={56} bob />
        <div>
          <h1 className="display text-3xl leading-tight">Ghost Debts</h1>
          <p className="display text-lg italic text-violet-200">
            Raise your notebook from the dead.
          </p>
        </div>
      </header>
      <p className="text-zinc-300">
        Snap a page of your credit notebook. Anything the reader is unsure
        about haunts the page until you confirm it.
      </p>
      <LedgerHome />
    </main>
  );
}
