"use client";
// ============================================================
// AERIE — what can be done with a replacement
// The same buttons and dialog wherever one is shown, so it takes
// the view object, brings its own styles and needs nothing of the
// page around it.
// ============================================================
import React, { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { allowReplacementUpgrades, restoreReplaced, retryReplacementImport } from "@/app/(portal)/library/actions";
import { ModalShell } from "@/components/modals/ModalShell";
import { fmtBytes } from "@/lib/format";
import { reloadIfStale } from "@/lib/reloadIfStale";
import type { ReplacementResult, ReplacementView } from "@/lib/media/replacementTypes";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/request-dialog.css";
import "@/styles/replacements.css";

type What = "retry" | "allow" | "restore";

const ACTIONS: Record<What, (id: number) => Promise<ReplacementResult>> = {
  retry: (id) => retryReplacementImport(id),
  allow: (id) => allowReplacementUpgrades(id),
  restore: (id) => restoreReplaced(id),
};

const pad = (n: number) => String(n).padStart(2, "0");

/** "Season 2", "S02E04"; nothing for a movie. */
export function partOf(item: Pick<ReplacementView, "season" | "episodes">): string | undefined {
  if (item.season === null) return undefined;
  return item.episodes ? item.episodes.map((e) => `S${pad(item.season!)}E${pad(e)}`).join(", ") : `Season ${item.season}`;
}

const version = (text: string, bytes: number) => [text, fmtBytes(bytes)].filter(Boolean).join(", ");

/** Both versions in words, before anything is changed. */
function RestoreDialog({ item, onClose, onConfirm }: { item: ReplacementView; onClose: () => void; onConfirm: () => void }) {
  return createPortal(
    <ModalShell
      open
      sheet
      onClose={onClose}
      width={480}
      title="Bring back the old version"
      sub={[item.title, partOf(item)].filter(Boolean).join(", ")}
      footer={
        <div className="repl-confirm">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" data-changes className="btn btn-primary" onClick={onConfirm}>Bring it back</button>
        </div>
      }
    >
      <div className="repl-dialog">
        <dl>
          <div>
            <dt>Here now</dt>
            <dd>{version(item.newText, item.newSizeBytes)}</dd>
          </div>
          <div>
            <dt>Old version</dt>
            <dd>{version(item.oldText, item.oldSizeBytes)}</dd>
          </div>
        </dl>
        <p>The old version takes the place of the file here, which goes to the recycle bin. You can switch again for as long as it is there.</p>
      </div>
    </ModalShell>,
    document.body,
  );
}

export function ReplacementActions({ item, onChanged }: { item: ReplacementView; onChanged: () => void }) {
  const [busyWith, setBusyWith] = useState<What | null>(null);
  const [result, setResult] = useState<ReplacementResult | null>(null);
  const [asking, setAsking] = useState(false);
  const close = useCallback(() => setAsking(false), []);
  // State arrives a render late: this stops a second tap at once.
  const busy = useRef(false);

  const run = async (what: What) => {
    if (busy.current) return;
    busy.current = true;
    setBusyWith(what);
    setResult(null);
    try {
      setResult(await ACTIONS[what](item.id));
    } catch (e) {
      reloadIfStale(e);
      setResult({ ok: false, message: "No answer came back. Check the page before trying again." });
    }
    busy.current = false;
    setBusyWith(null);
    onChanged();
  };

  const { retryImport, allowUpgrades, restore } = item.may;
  if (!retryImport && !allowUpgrades && !restore && !result) return null;
  return (
    <div className="repl-actions">
      {retryImport && (
        <BusyButton data-changes className="btn btn-primary" busy={busyWith === "retry"} busyText="Importing" disabled={busyWith !== null} onClick={() => void run("retry")}>
          Try the import again
        </BusyButton>
      )}
      {restore && (
        <BusyButton data-changes className="btn btn-secondary" busy={busyWith === "restore"} busyText="Bringing it back" disabled={busyWith !== null} aria-haspopup="dialog" onClick={() => setAsking(true)}>
          Bring back the old version
        </BusyButton>
      )}
      {allowUpgrades && (
        <BusyButton data-changes className="btn btn-secondary" busy={busyWith === "allow"} busyText="Changing" disabled={busyWith !== null} onClick={() => void run("allow")}>
          Allow upgrades again
        </BusyButton>
      )}
      <p className="repl-result" role="status" data-tone={result && !result.ok ? "bad" : undefined}>
        {result?.message}
      </p>
      {asking && restore && (
        <RestoreDialog
          item={item}
          onClose={close}
          onConfirm={() => {
            close();
            void run("restore");
          }}
        />
      )}
    </div>
  );
}
