"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { saveConfirmedPage } from "@/lib/ledger";
import { loadSample } from "@/lib/sample";
import { toVerifyRows } from "@/lib/schema";
import { browserStore } from "@/lib/storage";
import {
  confirmCell,
  deleteRow,
  editAmount,
  editName,
  initVerifyState,
  type VerifyState,
} from "@/lib/verifyState";
import { Ghost } from "./Ghost";
import CaptureStep, { type ReadyPage } from "./CaptureStep";
import RowVerifier from "./RowVerifier";

type Stage =
  | { name: "capture" }
  | { name: "verify"; page: ReadyPage; state: VerifyState }
  | { name: "saved"; count: number };

export default function ScanFlow() {
  const autoSample = useSearchParams().get("sample") === "1";
  const [stage, setStage] = useState<Stage>({ name: "capture" });
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const unsaved = stage.name === "verify";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function openVerify(page: ReadyPage) {
    setSaveError(null);
    setStage({
      name: "verify",
      page,
      state: initVerifyState(toVerifyRows(page.reading), page.quality),
    });
  }

  async function trySample() {
    setSampleError(null);
    const out = await loadSample();
    if (!out.ok) {
      setSampleError(out.message);
      return;
    }
    openVerify({
      reading: out.reading,
      imageUrl: out.imageUrl,
      imageAlt: out.imageAlt,
      isSample: true,
      quality: null,
    });
  }

  // Opened from the home screen's "Try a sample page" button.
  const autoRan = useRef(false);
  useEffect(() => {
    if (!autoSample || autoRan.current) return;
    autoRan.current = true;
    void trySample();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSample]);

  if (stage.name === "capture") {
    return <CaptureStep onReady={openVerify} onTrySample={trySample} sampleError={sampleError} />;
  }

  if (stage.name === "saved") {
    return (
      <section className="flex flex-col items-center gap-4 text-center" role="status">
        <Ghost size={88} bob />
        <p className="display text-2xl">
          Saved {stage.count} {stage.count === 1 ? "row" : "rows"} to your ledger on this phone.
        </p>
        <button
          type="button"
          onClick={() => setStage({ name: "capture" })}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-violet-700 px-5 py-3 font-medium text-white"
        >
          Scan another page
        </button>
        <Link href="/" className="inline-flex min-h-11 items-center text-violet-200 underline">
          See your ledger
        </Link>
      </section>
    );
  }

  const { page, state } = stage;
  const update = (next: VerifyState) => setStage({ name: "verify", page, state: next });

  return (
    <RowVerifier
      state={state}
      isSample={page.isSample}
      pageTotalSen={page.reading.pageTotalSen}
      imageUrl={page.imageUrl}
      imageAlt={page.imageAlt}
      saveError={saveError}
      onConfirm={(key) => update(confirmCell(state, key))}
      onEditName={(id, text) => {
        const r = editName(state, id, text);
        if (!r.error) update(r.state);
        return r.error;
      }}
      onEditAmount={(id, text) => {
        const r = editAmount(state, id, text);
        if (!r.error) update(r.state);
        return r.error;
      }}
      onDelete={(id) => update(deleteRow(state, id))}
      onSave={() => {
        const result = saveConfirmedPage(state.rows, state.resolved, browserStore(), {
          isSample: page.isSample,
          quality: state.quality,
        });
        if (result.ok) {
          setSaveError(null);
          setStage({ name: "saved", count: result.saved });
        } else if (result.reason === "duplicate") {
          setSaveError("This page is already in your ledger. Nothing was saved.");
        } else if (result.reason === "unresolved") {
          setSaveError("Some cells still need checking. Nothing was saved.");
        } else {
          setSaveError("Nothing was saved. Your phone would not store it. Please try again.");
        }
      }}
      onCancel={() => {
        if (window.confirm("Discard this page? Nothing has been saved yet.")) {
          setStage({ name: "capture" });
        }
      }}
    />
  );
}
