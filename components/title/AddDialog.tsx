"use client";
// ============================================================
// AERIE — add a title to Radarr or Sonarr
// Quality, folder, for a series what to follow, and whether to
// search at once. A bottom sheet on a phone. The last choice is
// kept on the device.
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { Icon } from "@/components/primitives";
import { ModalShell } from "@/components/modals/ModalShell";
import { addTitle } from "@/app/(portal)/library/actions";
import { fmtBytes } from "@/lib/format";
import { reloadIfStale } from "@/lib/reloadIfStale";
import { MONITOR_CHOICES, type AddOptions, type MonitorChoice } from "@/lib/media/addTypes";
import type { ChangeResult } from "@/lib/media/monitorTypes";
import type { TitleDetail, TitleKind } from "@/lib/media/titleTypes";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/add-title.css";

const MONITOR_TEXT: Record<MonitorChoice, string> = {
  all: "All episodes",
  future: "Only future episodes",
  missing: "Missing episodes",
};

interface Choice {
  profileId?: number;
  folderId?: number;
  monitor: MonitorChoice;
  search: boolean;
}

/** An `aerie.` key, so signing out deletes it. */
const storeKey = (kind: TitleKind) => `aerie.add.${kind}`;

function remembered(kind: TitleKind): Partial<Choice> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(storeKey(kind)) ?? "null");
    return kept && typeof kept === "object" ? (kept as Partial<Choice>) : {};
  } catch {
    return {};
  }
}

/** The last choice as far as it is still offered, else what the service uses most. */
function preselect(options: AddOptions, kept: Partial<Choice>): Choice {
  const offered = (list: { id: number }[], id: number | undefined) => list.some((x) => x.id === id);
  return {
    profileId: offered(options.profiles, kept.profileId) ? kept.profileId : options.profileId,
    folderId: offered(options.folders, kept.folderId) ? kept.folderId : options.folderId,
    monitor: MONITOR_CHOICES.includes(kept.monitor as MonitorChoice) ? kept.monitor! : "all",
    search: typeof kept.search === "boolean" ? kept.search : true,
  };
}

export function AddDialog({ title, onClose, onSent }: {
  title: TitleDetail;
  onClose: () => void;
  /** after anything was sent, successfully or not */
  onSent: () => void;
}) {
  const { kind } = title;
  const series = kind === "series";
  const id = series ? title.tvdbId! : title.tmdbId!;
  const viewerUrl = useViewerUrl();
  const [options, setOptions] = useState<AddOptions | "failed" | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ChangeResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  // State arrives a render late: this stops a second tap at once.
  const busy = useRef(false);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(viewerUrl(`/api/media/add-options?kind=${kind}`), { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const read = (await res.json()) as AddOptions;
        setOptions(read);
        setChoice(preselect(read, remembered(kind)));
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setOptions("failed");
      });
    return () => ctrl.abort();
  }, [kind, attempt, viewerUrl]);

  const ready = options && options !== "failed" ? options : null;
  const nothing = !!ready && (ready.profiles.length === 0 || ready.folders.length === 0);
  const change = (next: Partial<Choice>) => setChoice((c) => c && { ...c, ...next });

  const send = async () => {
    if (busy.current || !choice?.profileId || !choice.folderId) return;
    busy.current = true;
    setSending(true);
    setResult(null);
    try {
      localStorage.setItem(storeKey(kind), JSON.stringify(choice));
    } catch {
      // Storage is full or off: the choice just isn't kept.
    }
    let r: ChangeResult;
    try {
      const { profileId, folderId, monitor, search } = choice;
      r = await addTitle({ kind, id, profileId, folderId, search, ...(series ? { monitor } : {}) });
    } catch (e) {
      reloadIfStale(e);
      r = { ok: false, message: "That couldn’t be sent. Please try again." };
    }
    setResult(r);
    setSending(false);
    busy.current = r.ok;
    onSent();
  };

  let footer: React.ReactNode = null;
  if (result?.ok) {
    footer = <button type="button" className="btn btn-primary btn-wide" onClick={onClose}>Done</button>;
  } else if (options === "failed") {
    footer = (
      <button type="button" className="btn btn-primary btn-wide" data-offline-ok onClick={() => {
        setOptions(null);
        setAttempt((n) => n + 1);
      }}>Try again</button>
    );
  } else if (ready && choice && !nothing) {
    footer = (
      <>
        {result && <p className="reqd-over" role="alert">{result.message}</p>}
        <BusyButton className="btn btn-primary btn-wide" busy={sending} busyText="Adding" disabled={!choice.profileId || !choice.folderId} onClick={send}>
          {series ? "Add series" : "Add movie"}
        </BusyButton>
      </>
    );
  }

  const name = title.title ?? "This title";
  // On the body: the phone's footer would otherwise hold the sheet below the rest of the page.
  return createPortal(
    <ModalShell open sheet onClose={onClose} width={520} title={series ? "Add a series" : "Add a movie"} footer={footer && <div className="reqd-foot">{footer}</div>}>
      <div className="reqd">
        <div className="reqd-head">
          <div className="reqd-poster">
            {title.poster ? <img src={title.poster} alt="" /> : <Icon name={series ? "live_tv" : "movie"} size={32} />}
          </div>
          <div>
            <h3>{name}</h3>
            <p>{[series ? "Series" : "Movie", title.year].filter(Boolean).join(", ")}</p>
          </div>
        </div>
        {result?.ok ? (
          <div className="reqd-done" role="status">
            <Icon name="check" size={32} />
            <strong>Added</strong>
            <p>{choice?.search ? "A search has started." : "Nothing is being searched for yet."}</p>
          </div>
        ) : options === "failed" ? (
          <p className="reqd-note" role="alert">The choices couldn’t be read right now.</p>
        ) : !ready || !choice ? (
          <p className="reqd-note" role="status">Checking…</p>
        ) : nothing ? (
          <p className="reqd-note">{ready.profiles.length === 0 ? "There is no quality profile to add it with." : "There is no folder to add it to."}</p>
        ) : (
          <>
            <label className="add-field">
              Quality
              <select className="input" value={choice.profileId ?? ""} onChange={(e) => change({ profileId: Number(e.target.value) })}>
                {ready.profiles.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="add-field">
              Folder
              <select className="input" value={choice.folderId ?? ""} onChange={(e) => change({ folderId: Number(e.target.value) })}>
                {ready.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.freeBytes === undefined ? f.label : `${f.label} (${fmtBytes(f.freeBytes)} free)`}
                  </option>
                ))}
              </select>
            </label>
            {series && (
              <label className="add-field">
                Monitor
                <select className="input" value={choice.monitor} onChange={(e) => change({ monitor: e.target.value as MonitorChoice })}>
                  {MONITOR_CHOICES.map((m) => (
                    <option key={m} value={m}>{MONITOR_TEXT[m]}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="add-check">
              Search right away
              <input type="checkbox" checked={choice.search} onChange={(e) => change({ search: e.target.checked })} />
            </label>
          </>
        )}
      </div>
    </ModalShell>,
    document.body,
  );
}
