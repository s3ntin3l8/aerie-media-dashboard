"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/primitives";
import { ReportButton } from "@/components/issues/ReportProblem";
import { MediaLinks } from "@/components/modals/MediaLinks";
import { useData } from "@/components/portal/DataProvider";
import { Cover } from "@/components/views/discover/Cover";
import { RequestStanding } from "@/components/views/requests/RequestStanding";
import { TitleLink } from "@/components/title/TitleLink";
import { linkCtxFromServices, mediaLinks } from "@/lib/media/links";
import { requestKindText, type MyRequest } from "@/lib/media/requestStatusTypes";
import { youAsked } from "@/lib/requests/waitingTypes";

/** `write` is `requests` write: the server refuses the actions without it. */
export function RequestRow({ request: r, write, canQuality, onChange, onCancel, onAskAgain, onReport }: {
  request: MyRequest;
  write: boolean;
  /** `library` write: a movie has only its quality to change. */
  canQuality: boolean;
  onChange: (r: MyRequest) => void;
  onCancel: (r: MyRequest) => void;
  onAskAgain: (r: MyRequest) => void;
  /** Offered on a title that is here. */
  onReport?: (r: MyRequest) => void;
}) {
  const { services } = useData();
  const router = useRouter();
  const watch =
    r.state === "ready" || r.state === "partial"
      ? mediaLinks(
          { kind: r.kind, state: "available", tmdbId: r.tmdbId, plexUrl: r.plexUrl, jellyfinItemId: r.jellyfinItemId },
          linkCtxFromServices(services),
        ).filter((l) => l.role === "watch")
      : [];
  const asked = r.state === "waiting" ? youAsked(r) : null;
  return (
    <li className="myreq-row">
      <Cover art={r.art} kind={r.kind} />
      <div className="myreq-body">
        <h3>
          <TitleLink kind={r.kind} tmdbId={r.tmdbId} tvdbId={r.tvdbId}>{r.title}</TitleLink> <span>{requestKindText(r)}</span>
        </h3>
        <RequestStanding request={r} />
        {asked && <p>{asked}</p>}
        {r.reason && <p>“{r.reason}”</p>}
        {r.state !== "ready" && r.seasonDetails && (
          <ul className="myreq-seasons" aria-label={`Seasons of ${r.title}`}>
            {r.seasonDetails.map((s) => (
              <li key={s.season}>
                Season {s.season}: {s.have} of {s.total}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="myreq-actions">
        <MediaLinks links={watch} onOpenService={(svc, at) => router.push(at ? `/s/${svc}?at=${encodeURIComponent(at)}` : `/s/${svc}`)} />
        {write && r.state === "waiting" && (
          <>
            {(r.kind === "series" || canQuality) && (
              <button type="button" className="btn btn-secondary" onClick={() => onChange(r)}>
                <Icon name="edit" size={15} /> Change
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => onCancel(r)}>
              Cancel request
            </button>
          </>
        )}
        {write && onReport && (r.state === "ready" || r.state === "partial") && r.tmdbId != null && <ReportButton title={r.title} onClick={() => onReport(r)} />}
        {write && r.state === "declined" && r.tmdbId != null && (
          <button type="button" className="btn btn-secondary" onClick={() => onAskAgain(r)}>
            Ask again
          </button>
        )}
      </div>
    </li>
  );
}
