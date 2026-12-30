"use client";
// ============================================================
// AERIE — what can be done with a replacement
// The same buttons wherever one is shown, so it takes the view
// object and nothing of the page around it.
// ============================================================
import React, { useRef, useState } from "react";
import { allowReplacementUpgrades, retryReplacementImport } from "@/app/(portal)/library/actions";
import { reloadIfStale } from "@/lib/reloadIfStale";
import type { ReplacementResult, ReplacementView } from "@/lib/media/replacementTypes";

export function ReplacementActions({ item, onChanged }: { item: ReplacementView; onChanged: () => void }) {
  const [busyWith, setBusyWith] = useState<"retry" | "allow" | null>(null);
  const [result, setResult] = useState<ReplacementResult | null>(null);
  // State arrives a render late: this stops a second tap at once.
  const busy = useRef(false);

  const run = async (what: "retry" | "allow") => {
    if (busy.current) return;
    busy.current = true;
    setBusyWith(what);
    setResult(null);
    try {
      setResult(await (what === "retry" ? retryReplacementImport(item.id) : allowReplacementUpgrades(item.id)));
    } catch (e) {
      reloadIfStale(e);
      setResult({ ok: false, message: "No answer came back. Check the page before trying again." });
    }
    busy.current = false;
    setBusyWith(null);
    onChanged();
  };

  const { retryImport, allowUpgrades } = item.may;
  if (!retryImport && !allowUpgrades && !result) return null;
  return (
    <div className="repl-actions">
      {retryImport && (
        <button type="button" data-changes className="btn btn-primary" disabled={busyWith !== null} onClick={() => void run("retry")}>
          {busyWith === "retry" ? "Importing…" : "Try the import again"}
        </button>
      )}
      {allowUpgrades && (
        <button type="button" data-changes className="btn btn-secondary" disabled={busyWith !== null} onClick={() => void run("allow")}>
          {busyWith === "allow" ? "Changing…" : "Allow upgrades again"}
        </button>
      )}
      <p className="repl-result" role="status" data-tone={result && !result.ok ? "bad" : undefined}>
        {result?.message}
      </p>
    </div>
  );
}
