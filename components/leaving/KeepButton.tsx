"use client";
// ============================================================
// AERIE — "Please keep". The server decides whether the title is
// still on the list and whether this person may keep one more.
// ============================================================
import React, { useRef, useState } from "react";
import { Icon } from "@/components/primitives";
import { keepTitle } from "@/app/(portal)/library/leaving-actions";
import { keepLeftText, keptText, type KeepResult } from "@/lib/media/leavingTypes";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import { reloadIfStale } from "@/lib/reloadIfStale";

export function useKeep(onKept?: () => void) {
  const [result, setResult] = useState<KeepResult | null>(null);
  const [sending, setSending] = useState(false);
  // State arrives a render late: this stops a second tap at once.
  const busy = useRef(false);
  const keep = async (kind: LibraryKind, externalId: number) => {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    let r: KeepResult;
    try {
      r = await keepTitle({ kind, externalId });
    } catch (e) {
      reloadIfStale(e);
      r = { ok: false, message: "No answer came back. Check the page before trying again." };
    }
    setResult(r);
    setSending(false);
    busy.current = false;
    onKept?.();
  };
  return { keep, result, sending };
}

/** What became of the last "Please keep". */
export function KeepAnswer({ result }: { result: KeepResult | null }) {
  if (!result) return null;
  return (
    <p className="leaving-answer" role="status" data-ok={result.ok || undefined}>
      {result.ok ? `${keptText(result.until)} ${keepLeftText(result.left)}` : result.message}
    </p>
  );
}

export function KeepButton({ label, name, disabled, onClick }: { label: string; name: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" data-changes className="btn btn-tonal leaving-keep" disabled={disabled} aria-label={`${label}: ${name}`} onClick={onClick}>
      <span aria-hidden="true">
        <Icon name="favorite" size={18} />
      </span>
      {label}
    </button>
  );
}
