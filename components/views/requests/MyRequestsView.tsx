"use client";
// ============================================================
// AERIE — "your requests": where each one stands
// One tree for desktop and phone (styles/my-requests.css). The
// levels only decide what to show: the server checks every action.
// ============================================================
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/primitives";
import { LeavingRequests } from "@/components/leaving/LeavingRequests";
import { useLeaving } from "@/components/leaving/useLeaving";
import { ReportProblem } from "@/components/issues/ReportProblem";
import { useMyReports } from "@/components/issues/useMyReports";
import { YourReports } from "@/components/issues/YourReports";
import { changeTarget, RequestDialog, type RequestTarget } from "@/components/requests/RequestDialog";
import { useMessage } from "@/components/portal/MessageProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { useRefresh } from "@/components/portal/DataProvider";
import { EarlierList } from "@/components/views/requests/EarlierList";
import { RequestRow } from "@/components/views/requests/RequestRow";
import { useEarlier } from "@/components/views/requests/useEarlier";
import { useMyRequests } from "@/components/views/requests/useMyRequests";
import { deleteRequest } from "@/app/(portal)/requests/actions";
import { atLeast } from "@/lib/auth/sections";
import { UNLINKED_ACCOUNT } from "@/lib/display";
import { requestGroup, type MyRequest, type MyRequests, type RequestGroup } from "@/lib/media/requestStatusTypes";
import { periodText } from "@/lib/requests/dialog";
import { COVER, RowPlaceholders } from "@/components/Placeholders";

const GROUPS: [RequestGroup, string][] = [["ready", "Ready"], ["way", "On their way"], ["off", "Needs another look"]];
const NUMBERS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

export function headline(data: MyRequests | null, past = 0): string {
  if (!data) return "Your requests";
  if (!data.ok && data.items.length === 0) return "Your requests can’t be read right now.";
  const ready = data.items.filter((r) => r.state === "ready").length;
  if (ready === 1) return "One is ready for you.";
  if (ready > 1) return `${NUMBERS[ready - 1] ?? ready} are ready for you.`;
  return data.items.length || past ? "Nothing new is ready yet." : "Nothing asked for yet.";
}

export function allowanceText(left: MyRequests["left"]): string | null {
  if (!left) return null;
  const parts = [
    left.movies != null && `${left.movies} ${left.movies === 1 ? "movie" : "movies"}`,
    left.seasons != null && `${left.seasons} ${left.seasons === 1 ? "season" : "seasons"}`,
  ].filter(Boolean);
  return `${parts.join(" and ")} left to ask for${periodText(left.days ?? 0)}`;
}

/** A declined request is asked for anew. */
const askAgainTarget = (r: MyRequest): RequestTarget => ({ tmdbId: r.tmdbId, kind: r.kind, title: r.title, year: r.year, art: r.art });

type Dialog = { mode: "change" | "again"; request: MyRequest };

export function MyRequestsView({ switcher }: { switcher?: React.ReactNode }) {
  const { levels } = usePortal();
  const router = useRouter();
  const refresh = useRefresh();
  const { data, reload } = useMyRequests(atLeast(levels, "requests", "read"));
  const write = atLeast(levels, "requests", "write");
  const earlier = useEarlier(atLeast(levels, "requests", "read"), { everyone: false });
  const past = earlier.data?.items.length ?? 0;
  const reports = useMyReports(atLeast(levels, "requests", "read"));
  const [reporting, setReporting] = useState<MyRequest | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const { show } = useMessage();
  const changed = () => {
    reload();
    refresh();
  };
  const cancel = (r: MyRequest) =>
    void deleteRequest(r.id)
      .then((res) => {
        show({ text: res.message, tone: res.ok ? "ok" : "failed" });
        changed();
      })
      .catch(() => show({ text: "The request could not be cancelled. Please try again.", tone: "failed" }));

  const leavingOn = atLeast(levels, "requests", "read") && atLeast(levels, "library", "read");
  const leaving = useLeaving(leavingOn, true);
  // Something on the page is still on its way.
  const waiting =
    atLeast(levels, "requests", "read") && (!data || !reports.data || !earlier.data || (leavingOn && !leaving.data && !leaving.failed));
  // A title that is here (or partly) and leaving is listed once, under "Leaving soon".
  const going = leaving.data?.items ?? [];
  const items = (data?.items ?? []).filter(
    (r) => {
      // The id the list is keyed by: TMDB for a movie, TVDB for a series.
      const id = r.kind === "movie" ? r.tmdbId : r.tvdbId;
      return !((r.state === "ready" || r.state === "partial") && going.some((g) => g.kind === r.kind && g.externalId === id));
    },
  );
  const allowance = allowanceText(data?.left);

  return (
    <div className="myreq custom-scrollbar">
      <div className="myreq-page">
        <header className="myreq-head">
          {/* "Nothing asked for" only once the earlier ones have answered too. */}
          <h1>{headline(data && (items.length > 0 || earlier.data) ? { ...data, items } : null, past)}</h1>
          {allowance && <p>{allowance}</p>}
          {switcher}
          {write && (
            <button type="button" className="btn btn-primary myreq-ask" onClick={() => router.push("/")}>
              <Icon name="search" size={16} /> Ask for something
            </button>
          )}
        </header>
        {data && !data.linked && <p className="myreq-note">{UNLINKED_ACCOUNT}</p>}
        {data && data.ok && data.linked && earlier.data && items.length === 0 && past === 0 && <p className="myreq-note">What you ask for shows up here, with how far along it is.</p>}
        {GROUPS.map(([group, title]) => {
          const rows = items.filter((r) => requestGroup(r.state) === group);
          if (rows.length === 0) return null;
          return (
            <section key={group} className="myreq-group" aria-labelledby={`myreq-${group}`}>
              <h2 id={`myreq-${group}`}>{title}</h2>
              <ul>
                {rows.map((r) => (
                  <RequestRow
                    key={r.id}
                    request={r}
                    write={write}
                    canQuality={atLeast(levels, "library", "write")}
                    onChange={(request) => setDialog({ mode: "change", request })}
                    onCancel={cancel}
                    onAskAgain={(request) => setDialog({ mode: "again", request })}
                    onReport={setReporting}
                  />
                ))}
              </ul>
            </section>
          );
        })}
        {waiting && <RowPlaceholders label="Loading your requests…" rows={data ? 2 : 4} art={COVER} lines={3} />}
        <YourReports data={reports.data} />
        <LeavingRequests data={leaving.data} onKept={leaving.reload} />
        {/* Nothing settled yet: no heading for it. */}
        {earlier.data && (past > 0 || earlier.data.next !== undefined || !earlier.data.ok) && (
          <section className="myreq-group earlier-group" aria-labelledby="myreq-earlier">
            <h2 id="myreq-earlier">Earlier</h2>
            <EarlierList earlier={earlier} />
          </section>
        )}
      </div>
      {dialog && (
        <RequestDialog
          target={dialog.mode === "change" ? changeTarget(dialog.request) : askAgainTarget(dialog.request)}
          onClose={() => setDialog(null)}
          onSent={(result) => {
            show({ text: result.message, tone: result.ok ? "ok" : "failed" });
            if (result.ok) changed();
          }}
        />
      )}
      {reporting && (
        <ReportProblem
          target={{ kind: reporting.kind, tmdbId: reporting.tmdbId, tvdbId: reporting.tvdbId, title: reporting.title }}
          onClose={() => setReporting(null)}
          onSent={reports.reload}
        />
      )}
    </div>
  );
}
