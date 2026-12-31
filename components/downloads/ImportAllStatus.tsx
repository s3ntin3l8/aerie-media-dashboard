"use client";
// How "Import all" is going, and afterwards what it did. It stays until dismissed.
import React from "react";
import type { ImportAll } from "@/components/downloads/useImportAll";

export function ImportAllStatus({ bulk }: { bulk: ImportAll }) {
  if (bulk.progress) {
    return (
      <p className="aerie-dl-bulk" role="status">
        Importing {bulk.progress.at} of {bulk.progress.total}. If you leave this page, it stops after this one.
      </p>
    );
  }
  if (!bulk.result) return null;
  return (
    <div className="aerie-dl-bulk" data-failed={!bulk.result.ok || undefined}>
      <p role="status">{bulk.result.message}</p>
      <button type="button" className="btn btn-secondary" onClick={bulk.dismiss}>
        Dismiss
      </button>
    </div>
  );
}
