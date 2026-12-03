import { Suspense } from "react";
import CustomerView from "@/components/CustomerView";

export default function CustomerPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6">
      <Suspense fallback={<p className="text-zinc-300">Opening…</p>}>
        <CustomerView />
      </Suspense>
    </main>
  );
}
