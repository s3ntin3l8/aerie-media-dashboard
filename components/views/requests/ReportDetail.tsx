"use client";
// One report on a phone: everything on one page, with the actions at the bottom.
import React from "react";
import { Icon } from "@/components/primitives";
import { TitleLink } from "@/components/title/TitleLink";
import { Cover } from "@/components/views/discover/Cover";
import { useAnswerForm } from "@/components/views/requests/AnswerForm";
import { ChooseRelease, NoSeasonNote, ReleaseStatus } from "@/components/views/requests/ReportRelease";
import { Answers, Complaint, Reporter, whereText } from "@/components/views/requests/ReportParts";
import type { ReportActions } from "@/components/views/requests/useReportActions";
import { factsText, type InboxReport } from "@/lib/issues/types";

function AnswerFoot({ report, actions }: { report: InboxReport; actions: ReportActions }) {
  const form = useAnswerForm(report, actions);
  return (
    <>
      {form.field}
      <div className="inbox-detail-foot btn-foot">
        {form.problem}
        {form.buttons}
      </div>
    </>
  );
}

interface Props {
  report: InboxReport;
  write: boolean;
  actions: ReportActions;
  onBack: () => void;
  choose?: (r: InboxReport) => void;
}

export function ReportDetail({ report: r, write, actions, onBack, choose }: Props) {
  const where = whereText(r);
  return (
    <div className="inbox-detail" role="region" aria-label={r.title}>
      <button type="button" className="inbox-back" onClick={onBack}>
        <Icon name="chevron_left" size={20} /> Waiting
      </button>
      <div className="inbox-detail-head">
        <Cover art={r.art} kind={r.kind} />
        <div>
          <h1>
            <TitleLink kind={r.kind} tmdbId={r.tmdbId} tvdbId={r.tvdbId}>{r.title}</TitleLink>
          </h1>
          {where && <p>{where}</p>}
          <Reporter report={r} />
        </div>
      </div>
      <Complaint report={r} />
      {r.facts && (
        <p className="inbox-file">
          <strong>The file</strong> {factsText(r.facts)}
        </p>
      )}
      <ReleaseStatus report={r} choose={choose} write={write} actions={actions} />
      <ChooseRelease report={r} choose={choose} />
      <NoSeasonNote report={r} choose={choose} />
      <Answers report={r} />
      {write && <AnswerFoot report={r} actions={actions} />}
    </div>
  );
}
