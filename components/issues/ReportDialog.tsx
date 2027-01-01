"use client";
// ============================================================
// AERIE — "What's wrong with it?"
// A dialog on a desktop, a bottom sheet on a phone. Loaded only
// when opened (components/issues/ReportProblem.tsx).
// ============================================================
import React, { useEffect, useId, useState } from "react";
import { getReportOptions, reportProblem } from "@/app/(portal)/requests/report-actions";
import { Icon } from "@/components/primitives";
import { ModalShell } from "@/components/modals/ModalShell";
import { ReportEntry } from "@/components/issues/ReportEntry";
import { MAX_NOTE, NO_REPORT_ACCOUNT, PROBLEMS, type ProblemType, type ReportOptions, type ReportResult, type ReportSubject } from "@/lib/issues/types";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/request-dialog.css";
import "@/styles/reports.css";
import { Loading, Skeleton } from "@/components/Skeleton";
import "@/styles/placeholders.css";

export interface ReportTarget extends ReportSubject {
  title: string;
  /** Series, when known. */
  season?: number;
  episode?: number;
}

const UNREADABLE = "That couldn’t be checked right now. Please try again.";

const whole = (value: string) => (value ? Number(value) : undefined);

/** The form to come, shape for shape, so the dialog keeps its height. */
function FormPlaceholder({ series }: { series: boolean }) {
  const field = (w: number, h: number) => (
    <div className="ph-field">
      <Skeleton w={w} h={14} radius={6} />
      <Skeleton w="100%" h={h} radius={10} />
    </div>
  );
  return (
    <Loading label="Loading…">
      <div className="reqd-shapes">
        {series && <div className="report-where">{field(60, 44)}{field(60, 44)}</div>}
        <div className="report-kinds">
          {PROBLEMS.map((p) => (
            <div key={p.type} className="report-kind">
              <Skeleton w={22} h={22} radius={6} />
              <span className="report-kind-text">
                <Skeleton w="40%" h={15} radius={6} />
                <Skeleton w="65%" h={12} radius={6} />
              </span>
            </div>
          ))}
        </div>
        {field(160, 80)}
      </div>
    </Loading>
  );
}

export default function ReportDialog({ target, onClose, onSent }: { target: ReportTarget; onClose: () => void; onSent?: () => void }) {
  const [options, setOptions] = useState<ReportOptions | null>(null);
  const [type, setType] = useState<ProblemType | null>(null);
  const [note, setNote] = useState("");
  const [season, setSeason] = useState(target.season);
  const [episode, setEpisode] = useState(target.episode);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReportResult | null>(null);
  const id = useId();
  const series = target.kind === "series";

  useEffect(() => {
    let live = true;
    getReportOptions({ kind: target.kind, tmdbId: target.tmdbId, tvdbId: target.tvdbId })
      .then((o) => live && setOptions(o))
      .catch(() => live && setOptions({ status: "failed", message: UNREADABLE }));
    return () => {
      live = false;
    };
  }, [target.kind, target.tmdbId, target.tvdbId]);

  const ready = options?.status === "ready" ? options : null;
  const chosenSeason = ready?.seasons.find((s) => s.season === season);
  const chosenEpisode = chosenSeason && episode && episode <= chosenSeason.episodes ? episode : undefined;
  const complete = !series || (chosenSeason != null && chosenEpisode != null);
  const existing = complete
    ? (result?.report ?? ready?.open.find((r) => !series || (r.season === season && r.episode === chosenEpisode)))
    : undefined;
  const sent = result?.ok === true;
  const form = ready && !existing && !sent;

  const send = async () => {
    if (!type) return;
    setBusy(true);
    setResult(null);
    try {
      const answer = await reportProblem({
        kind: target.kind,
        tmdbId: target.tmdbId,
        tvdbId: target.tvdbId,
        type,
        note,
        ...(series ? { season, episode: chosenEpisode } : {}),
      });
      setResult(answer);
      if (answer.ok) onSent?.();
    } catch {
      setResult({ ok: false, message: "The report could not be sent. Please try again." });
    }
    setBusy(false);
  };

  return (
    <ModalShell
      open
      sheet
      onClose={onClose}
      title="What’s wrong with it?"
      sub={target.title}
      width={480}
      footer={
        <div className="reqd-foot">
          {result && !result.ok && !result.report && (
            <p className="reqd-over" role="alert">
              {result.message}
            </p>
          )}
          {form ? (
            <BusyButton className="btn btn-primary btn-wide" busy={busy} busyText="Sending" disabled={!type || !complete} onClick={() => void send()}>
              Send
            </BusyButton>
          ) : (
            <button type="button" className="btn btn-secondary btn-wide" data-offline-ok onClick={onClose}>
              {sent ? "Done" : "Close"}
            </button>
          )}
        </div>
      }
    >
      <div className="reqd">
        {!options && <FormPlaceholder series={series} />}
        {options?.status === "no-account" && <p className="reqd-note" role="status">{NO_REPORT_ACCOUNT}</p>}
        {options?.status === "failed" && <p className="reqd-note" role="alert">{options.message}</p>}
        {sent && <p className="reqd-note" role="status">{result.message}</p>}
        {ready && !sent && series && (
          <div className="report-where">
            <label htmlFor={`${id}-s`}>
              Season
              <select id={`${id}-s`} className="input" value={chosenSeason?.season ?? ""} onChange={(e) => { setSeason(whole(e.target.value)); setEpisode(undefined); setResult(null); }}>
                <option value="">Choose…</option>
                {ready.seasons.map((s) => (
                  <option key={s.season} value={s.season}>Season {s.season}</option>
                ))}
              </select>
            </label>
            <label htmlFor={`${id}-e`}>
              Episode
              <select id={`${id}-e`} className="input" value={chosenEpisode ?? ""} disabled={!chosenSeason} onChange={(e) => { setEpisode(whole(e.target.value)); setResult(null); }}>
                <option value="">Choose…</option>
                {Array.from({ length: chosenSeason?.episodes ?? 0 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>Episode {n}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        {existing && !sent && (
          <>
            <p className="reqd-note" role="status">You have already reported this. It is still open.</p>
            <ReportEntry report={existing} />
          </>
        )}
        {form && (
          <>
            <fieldset className="report-kinds">
              <legend className="report-sr">What is wrong</legend>
              {PROBLEMS.map((p) => (
                <label key={p.type} className={`report-kind${type === p.type ? " is-on" : ""}`}>
                  <span className="report-icon" aria-hidden="true"><Icon name={p.icon} size={22} /></span>
                  <span className="report-kind-text">
                    <strong>{p.label}</strong>
                    <span>{p.hint}</span>
                  </span>
                  <input type="radio" name={`${id}-type`} value={p.type} checked={type === p.type} onChange={() => setType(p.type)} />
                </label>
              ))}
            </fieldset>
            <label className="decline-reason" htmlFor={`${id}-n`}>
              Tell us more, if you like
              <textarea id={`${id}-n`} className="input" rows={3} maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </>
        )}
      </div>
    </ModalShell>
  );
}
