"use client";
// ============================================================
// AERIE — "your requests": where each one stands
// One tree for desktop and phone (styles/my-requests.css). The
// levels only decide what to show: the server checks every action.
// ============================================================
import React, { useState } from "react";
import { Icon } from "@/components/primitives";
import { RequestModal } from "@/components/modals/RequestModal";
import { Toast } from "@/components/modals/Toast";
import { usePortal } from "@/components/portal/PortalProvider";
import { useRefresh } from "@/components/portal/DataProvider";
import { RequestRow } from "@/components/views/requests/RequestRow";
import { useMyRequests } from "@/components/views/requests/useMyRequests";
import { deleteRequest, editRequest, submitRequest } from "@/app/(portal)/requests/actions";
import { atLeast } from "@/lib/auth/sections";
import { UNLINKED_ACCOUNT } from "@/lib/display";
import { requestGroup, type MyRequest, type MyRequests, type RequestGroup } from "@/lib/media/requestStatusTypes";
import type { DiscoverItem } from "@/lib/types";

const GROUPS: [RequestGroup, string][] = [["ready", "Ready"], ["way", "On their way"], ["off", "Needs another look"]];
const NUMBERS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

export function headline(data: MyRequests | null): string {
  if (!data) return "Your requests";
  if (!data.ok && data.items.length === 0) return "Your requests can’t be read right now.";
  const ready = data.items.filter((r) => r.state === "ready").length;
  if (ready === 1) return "One is ready for you.";
  if (ready > 1) return `${NUMBERS[ready - 1] ?? ready} are ready for you.`;
  return data.items.length ? "Nothing new is ready yet." : "Nothing asked for yet.";
}

export function allowanceText(left: MyRequests["left"]): string | null {
  if (!left) return null;
  const parts = [
    left.movies != null && `${left.movies} ${left.movies === 1 ? "movie" : "movies"}`,
    left.seasons != null && `${left.seasons} ${left.seasons === 1 ? "season" : "seasons"}`,
  ].filter(Boolean);
  const window = left.days === 7 ? " this week" : left.days ? ` in these ${left.days} days` : "";
  return `${parts.join(" and ")} left to ask for${window}`;
}

/** The request dialog's picture of a request that already exists. */
function pickOf(r: MyRequest): DiscoverItem {
  return {
    id: String(r.tmdbId ?? r.id),
    title: r.title,
    kind: r.kind,
    year: r.year,
    rating: 0,
    state: null,
    overview: r.overview ?? "",
    art: r.art,
    // The show's seasons, not just the ones asked for, so more can be added.
    seasons: r.kind === "series" ? Math.max(r.seasonCount ?? 1, ...(r.seasons ?? [])) : undefined,
  };
}

type Dialog = { mode: "new" } | { mode: "change" | "again"; request: MyRequest };

export function MyRequestsView() {
  const { levels } = usePortal();
  const refresh = useRefresh();
  const { data, reload } = useMyRequests(atLeast(levels, "requests", "read"));
  const write = atLeast(levels, "requests", "write");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 4000);
  };
  const changed = () => {
    reload();
    refresh();
  };
  const cancel = (r: MyRequest) =>
    void deleteRequest(r.id)
      .then((res) => {
        flash(res.message);
        changed();
      })
      .catch(() => flash("The request could not be cancelled. Please try again."));

  const items = data?.items ?? [];
  const allowance = allowanceText(data?.left);
  const chosen = dialog && dialog.mode !== "new" ? dialog.request : undefined;

  return (
    <div className="myreq custom-scrollbar">
      <div className="myreq-page">
        <header className="myreq-head">
          <h1>{headline(data)}</h1>
          {allowance && <p>{allowance}</p>}
          {write && (
            <button type="button" className="btn btn-primary myreq-ask" onClick={() => setDialog({ mode: "new" })}>
              <Icon name="search" size={16} /> Ask for something
            </button>
          )}
        </header>
        {data && !data.linked && <p className="myreq-note">{UNLINKED_ACCOUNT}</p>}
        {data && data.ok && data.linked && items.length === 0 && <p className="myreq-note">What you ask for shows up here, with how far along it is.</p>}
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
                    onChange={(request) => setDialog({ mode: "change", request })}
                    onCancel={cancel}
                    onAskAgain={(request) => setDialog({ mode: "again", request })}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {dialog && (
        <RequestModal
          open
          mode="request"
          initialPick={chosen ? pickOf(chosen) : undefined}
          initialSelectedSeasons={chosen?.seasons}
          onClose={() => setDialog(null)}
          onSubmit={async (pick, quality, seasons) => {
            const picked = Object.keys(seasons).filter((k) => seasons[Number(k)]).map(Number);
            const result = dialog.mode === "change" ? await editRequest(dialog.request.id, picked, quality) : await submitRequest(pick, picked, quality);
            flash(result.message);
            if (result.ok) changed();
            return result;
          }}
          onAct={() => {}}
        />
      )}
      <Toast message={toast} />
    </div>
  );
}
