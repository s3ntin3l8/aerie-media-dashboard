"use client";
// One report in the list. On a phone the title and "Answer" open the report's own page.
import React from "react";
import { TitleLink } from "@/components/title/TitleLink";
import { Cover } from "@/components/views/discover/Cover";
import { ChooseRelease, NoSeasonNote, ReleaseStatus } from "@/components/views/requests/ReportRelease";
import { Answers, Complaint, Reporter, whereText } from "@/components/views/requests/ReportParts";
import type { ReportActions } from "@/components/views/requests/useReportActions";
import { factsText, type InboxReport } from "@/lib/issues/types";
import { BusyButton } from "@/components/BusyButton";

interface Props {
  report: InboxReport;
  /** `approvals` write; without it there are no buttons. */
  write: boolean;
  actions: ReportActions;
  onAnswer: (r: InboxReport) => void;
  onOpen?: (r: InboxReport) => void;
  /** Missing without both `approvals` write and `library` write. */
  choose?: (r: InboxReport) => void;
}

export function ReportRow({ report: r, write, actions, onAnswer, onOpen, choose }: Props) {
  const busy = actions.busy === r.id;
  const where = whereText(r);
  return (
    <li className="myreq-row inbox-row report-row" data-report={r.id}>
      <Cover art={r.art} kind={r.kind} />
      <div className="myreq-body">
        <h3>
          {onOpen ? (
            <button type="button" className="inbox-open" onClick={() => onOpen(r)}>
              {r.title}
            </button>
          ) : (
            <TitleLink kind={r.kind} tmdbId={r.tmdbId} tvdbId={r.tvdbId}>{r.title}</TitleLink>
          )}{" "}
          {where && <span>{where}</span>}
        </h3>
        <Reporter report={r} />
        <Complaint report={r} />
        {r.facts && <p className="inbox-file">{factsText(r.facts)}</p>}
        <ReleaseStatus report={r} choose={choose} write={write} actions={actions} />
        <NoSeasonNote report={r} choose={choose} />
        {!onOpen && <Answers report={r} />}
      </div>
      {write && (
        <div className="inbox-actions">
          <ChooseRelease report={r} choose={choose} />
          <button type="button" className="btn btn-primary" aria-label={`Answer about ${r.title}`} disabled={busy} onClick={() => (onOpen ?? onAnswer)(r)}>
            Answer
          </button>
          {!onOpen &&
            (r.state === "open" ? (
              <BusyButton className="btn btn-secondary" aria-label={`Close the report about ${r.title}`} busy={busy && actions.doing === "close"} busyText="Closing" disabled={busy} onClick={() => void actions.close(r)}>
                Close
              </BusyButton>
            ) : (
              <BusyButton className="btn btn-secondary" aria-label={`Open again: ${r.title}`} busy={busy && actions.doing === "reopen"} busyText="Opening again" disabled={busy} onClick={() => void actions.reopen(r)}>
                Open again
              </BusyButton>
            ))}
        </div>
      )}
    </li>
  );
}
