"use client";

import { useState } from "react";
import CaptureStep, { type ReadyPage } from "./CaptureStep";

export default function ScanFlow() {
  const [page, setPage] = useState<ReadyPage | null>(null);
  const [sampleError, setSampleError] = useState<string | null>(null);

  if (page) {
    return <p>{page.reading.rows.length} rows read.</p>;
  }
  return (
    <CaptureStep
      onReady={setPage}
      onTrySample={() => setSampleError(null)}
      sampleError={sampleError}
    />
  );
}
