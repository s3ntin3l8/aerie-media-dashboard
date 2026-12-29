"use client";
// ============================================================
// AERIE — ask for a title, or change what was asked for
// Poster, title, year and what will be requested, with one main
// button. A bottom sheet on a phone. The server decides what can
// be chosen and checks it again when it is sent.
// ============================================================
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/primitives";
import { ModalShell } from "@/components/modals/ModalShell";
import { usePortal } from "@/components/portal/PortalProvider";
import { atLeast } from "@/lib/auth/sections";
import { askLabel, BLOCKED_TEXT, overLimit, preselect, seasonName, usedText, type RequestOptions, type SeasonOption } from "@/lib/requests/dialog";
import { editRequest, getQualityProfiles, getRequestOptions, submitRequest, type SubmitResult } from "@/app/(portal)/requests/actions";
import type { MediaKind, MediaRequest, QualityProfile } from "@/lib/types";

export interface RequestTarget {
  tmdbId?: number;
  kind: MediaKind;
  title: string;
  year?: number;
  art?: string;
  /** set to change this request instead of asking anew */
  requestId?: string;
}

/** The dialog's target for changing a request. */
export const changeTarget = (r: Pick<MediaRequest, "id" | "kind" | "title" | "year" | "art">): RequestTarget => ({ requestId: r.id, kind: r.kind, title: r.title, year: r.year, art: r.art });

/** More than this and the rest sit behind "Show more". */
const SHOWN = 4;

function reloadIfStale(e: unknown) {
  if (String(e).includes("Failed to find Server Action")) window.location.reload();
}

export function RequestDialog({ target, onClose, onSent }: {
  target: RequestTarget;
  onClose: () => void;
  /** after anything was sent, successfully or not */
  onSent?: (result: SubmitResult) => void;
}) {
  const { levels } = usePortal();
  const advanced = atLeast(levels, "library", "write");
  const { tmdbId, kind, requestId } = target;
  const [options, setOptions] = useState<RequestOptions | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [all, setAll] = useState(false);
  const [profiles, setProfiles] = useState<QualityProfile[] | null>(null);
  const [quality, setQuality] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  // State arrives a render late: this stops a second tap at once.
  const busy = useRef(false);

  useEffect(() => {
    let live = true;
    getRequestOptions(requestId ? { requestId } : { tmdbId, kind })
      .then((o) => {
        if (!live) return;
        setOptions(o);
        if (o.status === "ready") setChosen(preselect(o.seasons, o.own));
      })
      .catch((e) => {
        reloadIfStale(e);
        if (live) setOptions({ status: "failed", message: "That couldn’t be checked right now. Please try again." });
      });
    return () => {
      live = false;
    };
  }, [tmdbId, kind, requestId, attempt]);

  useEffect(() => {
    if (!advanced) return;
    let live = true;
    getQualityProfiles(kind === "series" ? "tv" : "movie")
      .then((p) => live && setProfiles(p.filter((x) => x.id !== "default")))
      .catch((e) => {
        reloadIfStale(e);
        if (live) setProfiles([]);
      });
    return () => {
      live = false;
    };
  }, [advanced, kind]);

  const ready = options?.status === "ready" ? options : null;
  const series = kind === "series";
  // A change to a movie only has its quality, which was counted when it was asked for.
  const movieChange = !series && !!requestId;
  const over = ready && !movieChange ? overLimit(kind, ready.quota, chosen) : null;
  const nothingToDo = !!ready && ((!series && !!ready.blocked) || (movieChange && !advanced));
  const incomplete = (series && chosen.length === 0) || (movieChange && !quality);

  const send = useCallback(async () => {
    if (busy.current || !ready) return;
    busy.current = true;
    setSending(true);
    setResult(null);
    let r: SubmitResult;
    try {
      r = requestId
        ? await editRequest(requestId, chosen, quality || undefined)
        : await submitRequest({ id: String(ready.tmdbId), kind: ready.kind }, chosen, quality || undefined);
    } catch (e) {
      reloadIfStale(e);
      r = { ok: false, message: "That couldn’t be sent. Please try again." };
    }
    setResult(r);
    setSending(false);
    // A sent request stays sent; only a refused one can be tried again.
    busy.current = r.ok;
    onSent?.(r);
  }, [ready, requestId, chosen, quality, onSent]);

  const title = ready?.title ?? target.title;
  const year = ready?.year || target.year;
  const regular = ready?.seasons.filter((s) => s.number > 0).length ?? 0;
  const facts = [series ? "Series" : "Movie", year || null, regular > 0 ? `${regular} ${regular === 1 ? "season" : "seasons"}` : null].filter(Boolean).join(", ");
  const sent = result?.ok ? result : null;

  let footer: React.ReactNode = null;
  if (sent) {
    footer = <button type="button" className="btn btn-primary reqd-main" onClick={onClose}>Done</button>;
  } else if (options?.status === "failed") {
    footer = <button type="button" className="btn btn-primary reqd-main" onClick={() => {
      setOptions(null);
      setAttempt((n) => n + 1);
    }}>Try again</button>;
  } else if (ready && !nothingToDo) {
    footer = (
      <>
        {over && <p className="reqd-over" id="reqd-over">{over}</p>}
        {result && <p className="reqd-over" role="alert">{result.message}</p>}
        <button type="button" className="btn btn-primary reqd-main" aria-describedby={over ? "reqd-over" : undefined} disabled={sending || !!over || incomplete} onClick={send}>
          {sending ? "Sending…" : requestId ? "Save changes" : askLabel(kind, chosen)}
        </button>
      </>
    );
  }

  return (
    <ModalShell open sheet onClose={onClose} width={520} title={requestId ? "Change your request" : series ? "Ask for a series" : "Ask for a movie"} footer={footer && <div className="reqd-foot">{footer}</div>}>
      <div className="reqd">
        <div className="reqd-head">
          <div className="reqd-poster">
            {target.art ? <img src={target.art} alt="" /> : <Icon name={series ? "live_tv" : "movie"} size={32} />}
          </div>
          <div>
            <h3>{title}</h3>
            <p>{facts}</p>
          </div>
        </div>
        {sent ? (
          <div className="reqd-done" role="status">
            <Icon name={sent.autoApproved ? "download" : "schedule"} size={32} />
            <strong>{requestId ? "Request updated" : sent.autoApproved ? "On its way" : "Waiting for an OK"}</strong>
            <p>{sent.autoApproved ? "It shows up in the library when it’s ready." : "Someone gives it an OK first."}</p>
          </div>
        ) : !options ? (
          <p className="reqd-note" role="status">Checking…</p>
        ) : options.status === "no-account" ? (
          <p className="reqd-note">Your sign-in isn’t linked to a request account yet, so you can’t ask for titles. The administrator can link it.</p>
        ) : options.status === "failed" ? (
          <p className="reqd-note" role="alert">{options.message}</p>
        ) : (
          <>
            {!series && options.blocked && <p className="reqd-note">{BLOCKED_TEXT[options.blocked]}.</p>}
            {series && (
              <Seasons
                seasons={options.seasons}
                chosen={chosen}
                all={all}
                onAll={() => setAll(true)}
                onToggle={(n) => setChosen((c) => (c.includes(n) ? c.filter((x) => x !== n) : [...c, n].sort((a, b) => a - b)))}
              />
            )}
            {!nothingToDo && (
              <p className="reqd-note">
                {!requestId && !quality && "It arrives in 4K if there is a 4K version. "}
                {options.quota && !movieChange && `${usedText(kind, options.quota)}.`}
              </p>
            )}
            {movieChange && !advanced && <p className="reqd-note">There is nothing to change for a movie.</p>}
            {movieChange && advanced && profiles?.length === 0 && <p className="reqd-note" role="alert">The quality choices couldn’t be read. Close this and try again.</p>}
            {advanced && !nothingToDo && !!profiles?.length && (
              <details className="reqd-more">
                <summary>More options</summary>
                <label>
                  Quality
                  <select className="input" value={quality} onChange={(e) => setQuality(e.target.value)}>
                    <option value="">{requestId ? "Leave as it is" : "Default"}</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </label>
              </details>
            )}
          </>
        )}
      </div>
    </ModalShell>
  );
}

function Seasons({ seasons, chosen, all, onAll, onToggle }: {
  seasons: SeasonOption[];
  chosen: number[];
  all: boolean;
  onAll: () => void;
  onToggle: (n: number) => void;
}) {
  // A long list starts short, but never hides what is chosen.
  const short = !all && seasons.length > SHOWN + 1;
  const shown = short ? seasons.filter((s, i) => i < SHOWN || chosen.includes(s.number)) : seasons;
  return (
    <fieldset className="reqd-seasons">
      <legend>Which seasons?</legend>
      {shown.map((s) => (
        <label key={s.number} className={`reqd-season${chosen.includes(s.number) ? " is-on" : ""}${s.blocked ? " is-off" : ""}`}>
          <span>
            <strong>{seasonName(s.number)}</strong>{" "}
            <span>{s.blocked ? BLOCKED_TEXT[s.blocked] : `${s.episodes} ${s.episodes === 1 ? "episode" : "episodes"}`}</span>
          </span>
          <input type="checkbox" checked={chosen.includes(s.number)} disabled={!!s.blocked} onChange={() => onToggle(s.number)} />
        </label>
      ))}
      {shown.length < seasons.length && (
        <button type="button" className="reqd-all" onClick={onAll}>
          Show {seasons.length - shown.length} more {seasons.length - shown.length === 1 ? "season" : "seasons"}
        </button>
      )}
    </fieldset>
  );
}
