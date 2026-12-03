"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  MESSAGES,
  checkFile,
  readLive,
  resizeImage,
  type ResizedPhoto,
} from "@/lib/clientRead";
import { ACCEPTED_TYPES } from "@/lib/image";
import type { PageQuality } from "@/lib/quality";
import type { Reading } from "@/lib/schema";
import {
  acknowledgeNotice,
  browserStore,
  dailyLimitReached,
  hasAcknowledgedNotice,
  recordLiveRead,
} from "@/lib/storage";

export interface ReadyPage {
  reading: Reading;
  imageUrl: string;
  imageAlt: string;
  isSample: boolean;
  /** Photo quality, or null for demo pages and when the check could not run. */
  quality: PageQuality | null;
}

const CHANGE_EVENT = "gd-change";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

const notifyChange = () => window.dispatchEvent(new Event(CHANGE_EVENT));

const button =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-5 py-3 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 disabled:cursor-not-allowed disabled:opacity-50";

export default function CaptureStep({
  onReady,
  onTrySample,
  sampleError,
}: {
  onReady: (page: ReadyPage) => void;
  onTrySample: () => void;
  sampleError: string | null;
}) {
  const ack = useSyncExternalStore(
    subscribe,
    () => hasAcknowledgedNotice(browserStore()),
    () => false,
  );
  const limitReached = useSyncExternalStore(
    subscribe,
    () => dailyLimitReached(browserStore(), new Date()),
    () => false,
  );
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const resized = useRef<ResizedPhoto | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function onPick(picked: File | null) {
    resized.current = null;
    setError(null);
    if (!picked) return;
    const problem = checkFile(picked);
    if (problem) {
      setFile(null);
      setPreviewUrl(null);
      setError(problem);
      return;
    }
    setFile(picked);
    setPreviewUrl(URL.createObjectURL(picked));
  }

  function acknowledge() {
    acknowledgeNotice(browserStore());
    notifyChange();
  }

  async function runRead() {
    if (!file || !previewUrl) return;
    setBusy(true);
    setError(null);
    try {
      if (!resized.current) {
        try {
          resized.current = await resizeImage(file);
        } catch {
          setError(MESSAGES.decode);
          return;
        }
      }
      const outcome = await readLive(resized.current.blob);
      if (!outcome.ok) {
        setError(outcome.message);
        return;
      }
      recordLiveRead(browserStore(), new Date());
      notifyChange();
      onReady({
        reading: outcome.reading,
        imageUrl: previewUrl,
        imageAlt: "The photo of the notebook page you chose",
        isSample: false,
        quality: resized.current.quality,
      });
    } finally {
      setBusy(false);
    }
  }

  const canRead = !!file && ack && !limitReached && !busy;
  const accept = ACCEPTED_TYPES.join(",");

  return (
    <section className="flex flex-col gap-5">
      <div
        className="rounded-lg border border-violet-400/50 bg-violet-950/40 p-4 text-sm leading-6"
        aria-labelledby="privacy-title"
        role="group"
      >
        <h2 id="privacy-title" className="mb-1 font-semibold">
          Before you scan
        </h2>
        <p>
          Your photo is sent once to an AI service to be read. It is not
          stored. Your ledger stays on this phone.
        </p>
        {ack ? (
          <p className="mt-2 text-violet-200">Understood. Thank you.</p>
        ) : (
          <button
            type="button"
            onClick={acknowledge}
            className={`${button} mt-3 bg-violet-700 text-white`}
          >
            I understand
          </button>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <label className={`${button} cursor-pointer bg-zinc-100 text-zinc-900`}>
          Take a photo
          <input
            type="file"
            accept={accept}
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              onPick(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
        </label>
        <label className={`${button} cursor-pointer border border-zinc-500`}>
          Choose a photo
          <input
            type="file"
            accept={accept}
            className="sr-only"
            onChange={(e) => {
              onPick(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
        </label>
      </div>

      {previewUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={previewUrl}
          alt="Preview of the notebook page you chose"
          className="max-h-80 w-full rounded-lg border border-zinc-700 object-contain"
        />
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-red-400 bg-red-950/50 p-3 text-sm">
          <p>{error}</p>
          {file && !error.startsWith("Please choose") && (
            <button
              type="button"
              onClick={runRead}
              disabled={!canRead}
              className={`${button} mt-2 border border-red-300`}
            >
              Try again
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={runRead}
          disabled={!canRead}
          className={`${button} bg-violet-700 text-white`}
        >
          {busy ? "Reading the page…" : "Read this page"}
        </button>
        {!ack && (
          <p className="text-sm text-zinc-300">
            Press &ldquo;I understand&rdquo; above to read a photo.
          </p>
        )}
        {limitReached && (
          <p className="text-sm text-amber-200">
            You have reached today&rsquo;s limit of live reads. The sample page
            still works.
          </p>
        )}
      </div>

      <div className="border-t border-zinc-700 pt-5">
        <button
          type="button"
          onClick={onTrySample}
          className={`${button} w-full border border-violet-300 text-violet-100`}
        >
          Try a sample page
        </button>
        <p className="mt-2 text-sm text-zinc-300">
          A made-up page. Nothing is sent anywhere.
        </p>
        {sampleError && (
          <p role="alert" className="mt-2 text-sm text-red-300">
            {sampleError}
          </p>
        )}
      </div>
    </section>
  );
}
