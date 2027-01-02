"use client";
// ============================================================
// AERIE — a title's menu and "Remove from library"
// Only with `library` write. Files stay unless the switch is put
// on; then the button says what it deletes. A bottom sheet on a
// phone, with the button far from where the menu entry was.
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { Icon } from "@/components/primitives";
import { ModalShell } from "@/components/modals/ModalShell";
import { RowMenu } from "@/components/downloads/RowMenu";
import { usePortal } from "@/components/portal/PortalProvider";
import { useTitlePage } from "@/components/title/TitleContext";
import { removeTitle } from "@/app/(portal)/library/actions";
import { atLeast } from "@/lib/auth/sections";
import { fmtBytes } from "@/lib/format";
import { fullDayText } from "@/lib/media/leavingTypes";
import { recycleBinText } from "@/lib/media/recycleBinText";
import { reloadIfStale } from "@/lib/reloadIfStale";
import type { RemoveInfo, RemoveResult } from "@/lib/media/removeTypes";
import type { TitleDetail } from "@/lib/media/titleTypes";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/downloads.css";
import "@/styles/request-dialog.css";
import "@/styles/add-title.css";
import "@/styles/remove-title.css";

const idOf = (title: TitleDetail) => (title.kind === "movie" ? title.tmdbId : title.tvdbId);

export function TitleMenu({ title }: { title: TitleDetail }) {
  const { levels } = usePortal();
  const { refresh } = useTitlePage();
  // The title as it was when the dialog opened: after removing, the page shows something else.
  const [removing, setRemoving] = useState<TitleDetail | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const offered = atLeast(levels, "library", "write") && Boolean(title.library) && Boolean(idOf(title));
  if (!offered && !removing) return null;

  const close = () => {
    setRemoving(null);
    // Back to the menu; after a removal there is none, so to the way back.
    const page = box.current?.closest(".title-page");
    requestAnimationFrame(() => (box.current?.querySelector("button") ?? page?.querySelector<HTMLElement>(".title-back"))?.focus());
  };

  return (
    <div className="title-menu" ref={box}>
      {offered && (
        <RowMenu
          name={title.title ?? "this title"}
          entries={[{ label: "Remove from library", icon: "delete", onSelect: () => setRemoving(title) }]}
        />
      )}
      {removing && <RemoveDialog title={removing} onClose={close} onSent={refresh} />}
    </div>
  );
}

export function RemoveDialog({ title, onClose, onSent }: {
  title: TitleDetail;
  onClose: () => void;
  /** after anything was sent, successfully or not */
  onSent: () => void;
}) {
  const { kind } = title;
  const id = idOf(title)!;
  const viewerUrl = useViewerUrl();
  const [info, setInfo] = useState<RemoveInfo | "failed" | "gone" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [exclude, setExclude] = useState(false);
  // The protection that was confirmed: a newer one has another token and is asked about again.
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<RemoveResult | null>(null);
  // State arrives a render late: this stops a second tap at once.
  const busy = useRef(false);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(viewerUrl(`/api/media/remove-info?kind=${kind}&id=${id}`), { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        if (res.status === 404) return setInfo("gone");
        if (!res.ok) throw new Error(String(res.status));
        setInfo((await res.json()) as RemoveInfo);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setInfo("failed");
      });
    return () => ctrl.abort();
  }, [kind, id, attempt, viewerUrl]);

  const send = async () => {
    if (busy.current) return;
    busy.current = true;
    const keptBy = info && typeof info === "object" ? info.kept : undefined;
    setSending(true);
    setResult(null);
    let r: RemoveResult;
    try {
      r = await removeTitle({ kind, externalId: id, deleteFiles, exclude, ...(keptBy ? { confirmKept: keptBy.token } : {}) });
    } catch (e) {
      reloadIfStale(e);
      r = { ok: false, message: "No answer came back. Check the page before trying again." };
    }
    setResult(r);
    setSending(false);
    busy.current = r.ok;
    // Someone may have asked to keep it meanwhile.
    if (!r.ok) setAttempt((n) => n + 1);
    onSent();
  };

  const ready = info && typeof info === "object" ? info : null;
  const size = ready ? fmtBytes(ready.sizeBytes) : "";
  const unconfirmed = Boolean(ready?.kept) && confirmed !== ready?.kept?.token;

  let footer: React.ReactNode = null;
  if (result?.ok || info === "gone") {
    footer = <button type="button" className="btn btn-primary btn-wide" onClick={onClose}>Done</button>;
  } else if (info === "failed") {
    footer = (
      <button type="button" className="btn btn-primary btn-wide" data-offline-ok onClick={() => {
        setInfo(null);
        setAttempt((n) => n + 1);
      }}>Try again</button>
    );
  } else if (ready) {
    footer = (
      <>
        {result && <p className="reqd-over" role="alert">{result.message}</p>}
        <BusyButton data-changes className="btn btn-wide remove-go" busy={sending} busyText="Removing" disabled={unconfirmed} onClick={send}>
          {deleteFiles ? `Delete ${size} of files` : "Remove from library"}
        </BusyButton>
      </>
    );
  }

  const name = title.title ?? "This title";
  return createPortal(
    <ModalShell open sheet onClose={onClose} width={520} title="Remove from library" footer={footer && <div className="reqd-foot">{footer}</div>}>
      <div className="reqd">
        <div className="reqd-head">
          <div className="reqd-poster">
            {title.poster ? <img src={title.poster} alt="" /> : <Icon name={kind === "series" ? "live_tv" : "movie"} size={32} />}
          </div>
          <div>
            <h3>{name}</h3>
            <p>{[kind === "series" ? "Series" : "Movie", title.year].filter(Boolean).join(", ")}</p>
          </div>
        </div>
        {result?.ok ? (
          <div className="reqd-done" role="status">
            <Icon name="check" size={32} />
            <strong>Removed</strong>
            <p>{deleteFiles ? "Its files were deleted." : "Its files are still in the folder."}</p>
            {result.warning && <p className="remove-warning">{result.warning}</p>}
          </div>
        ) : info === "gone" ? (
          <p className="reqd-note" role="status">This title is no longer in the library.</p>
        ) : info === "failed" ? (
          <p className="reqd-note" role="alert">Its folder and size couldn’t be read right now, so nothing can be removed.</p>
        ) : !ready ? (
          <p className="reqd-note" role="status">Checking…</p>
        ) : (
          <>
            <dl className="remove-facts">
              {ready.folder && (
                <div>
                  <dt>Folder</dt>
                  <dd>{ready.folder}</dd>
                </div>
              )}
              <div>
                <dt>Size</dt>
                <dd>{size}</dd>
              </div>
            </dl>
            {ready.kept && (
              <>
                <p className="remove-warning" role="alert">
                  {ready.kept.name} asked to keep this until {fullDayText(ready.kept.until)}. They will be told if you remove it.
                </p>
                <label className="add-check">
                  Remove it anyway
                  <input type="checkbox" checked={confirmed === ready.kept.token} disabled={sending} onChange={(e) => setConfirmed(e.target.checked ? ready.kept!.token : null)} />
                </label>
              </>
            )}
            {ready.downloading !== false && (
              <p className="reqd-note remove-queue">
                {ready.downloading
                  ? "A download of it is running. It continues unless it is removed under Downloads."
                  : "The downloads couldn’t be checked. A running one continues unless it is removed under Downloads."}
              </p>
            )}
            {ready.sizeBytes > 0 && (
              <label className="add-check">
                Also delete the files
                <input type="checkbox" role="switch" checked={deleteFiles} disabled={sending} onChange={(e) => setDeleteFiles(e.target.checked)} />
              </label>
            )}
            {deleteFiles && (
              <p className="remove-warning" role="alert">
                {size} of files will be deleted. {recycleBinText(ready.recycleBin)}
              </p>
            )}
            <label className="add-check">
              Stop import lists from adding it again
              <input type="checkbox" checked={exclude} disabled={sending} onChange={(e) => setExclude(e.target.checked)} />
            </label>
          </>
        )}
      </div>
    </ModalShell>,
    document.body,
  );
}
