"use client";
// ============================================================
// AERIE — "Choose another release" on a problem report
// The button, the release dialog with the report's reason on top,
// and how the chosen release's download is going.
// ============================================================
import React, { useCallback, useState } from "react";
import Link from "next/link";
import { replaceReportRelease } from "@/app/(portal)/requests/report-release-actions";
import { LazyReleasePicker } from "@/components/modals/LazyReleasePicker";
import { useMessage } from "@/components/portal/MessageProvider";
import { Icon } from "@/components/primitives";
import { problemLabel, whereText } from "@/components/views/requests/ReportParts";
import type { ReportActions } from "@/components/views/requests/useReportActions";
import { releaseTarget } from "@/lib/issues/releaseTarget";
import type { InboxReport } from "@/lib/issues/types";
import type { CurrentFile } from "@/lib/media/releaseText";
import type { GrabInput } from "@/lib/media/releaseTypes";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/report-release.css";

export const ON_ITS_WAY = "The new release is on its way.";

/** `choose` is missing for people without `approvals` write and `library` write. */
export function useReportRelease(may: boolean, onChanged: () => void) {
  const [chosen, setChosen] = useState<{ report: InboxReport; target: MonitorTarget } | null>(null);
  const { show } = useMessage();
  const close = useCallback(() => setChosen(null), []);
  const choose = useCallback((report: InboxReport) => {
    const target = releaseTarget(report);
    if (target) setChosen({ report, target });
  }, []);

  const dialog = chosen && (
    <LazyReleasePicker
      target={chosen.target}
      title={[chosen.report.title, whereText(chosen.report) || chosen.report.year].filter(Boolean).join(", ")}
      current={currentFileOf(chosen.report)}
      note={<Reason report={chosen.report} />}
      grab={(input: GrabInput) => replaceReportRelease(chosen.report.id, input)}
      onGrabbed={() => {
        close();
        show({ text: ON_ITS_WAY, tone: "ok" });
        onChanged();
      }}
      onClose={close}
    />
  );
  return { choose: may ? choose : undefined, dialog };
}

function currentFileOf({ facts }: InboxReport): CurrentFile | undefined {
  if (!facts) return undefined;
  const { quality, picture, sizeBytes, sound, sharedLanguages } = facts;
  return { quality, picture, sizeBytes, sound, languages: sharedLanguages };
}

function Reason({ report: r }: { report: InboxReport }) {
  return (
    <>
      <strong>
        {r.reporterName} reported: {r.finding ?? problemLabel(r)}.
      </strong>{" "}
      {r.note && <span>“{r.note}”</span>}
    </>
  );
}

export function ChooseRelease({ report: r, choose }: { report: InboxReport; choose?: (r: InboxReport) => void }) {
  if (!choose || r.state !== "open" || !releaseTarget(r)) return null;
  const wrongFile = r.type === "sound" || r.type === "picture";
  return (
    <button type="button" className={`btn ${wrongFile ? "btn-primary" : "btn-secondary"} report-release-choose`} data-changes {...LazyReleasePicker.preloadOn} aria-label={`Choose another release of ${r.title}`} onClick={() => choose(r)}>
      <Icon name="list" size={16} /> Choose another release
    </button>
  );
}

/** For a report about a whole series, which has no one search. */
export function NoSeasonNote({ report: r, choose }: { report: InboxReport; choose?: (r: InboxReport) => void }) {
  if (!choose || r.state !== "open" || r.kind !== "series" || r.season || !r.tvdbId) return null;
  return <p className="report-release-none">To choose another release, open the series and pick a season.</p>;
}

interface StatusProps {
  report: InboxReport;
  choose?: (r: InboxReport) => void;
  /** `approvals` write: may close it. */
  write: boolean;
  actions: ReportActions;
}

export function ReleaseStatus({ report: r, choose, write, actions }: StatusProps) {
  const replacement = r.state === "open" ? r.replacement : undefined;
  if (!replacement) return null;
  const { state, notes, importHref } = replacement;
  const again = choose && releaseTarget(r) ? " Choose another release." : "";
  return (
    <div className={`report-release report-release--${state}`}>
      <p className="report-release-state" role="status">
        {state === "coming" && "A new file is on its way."}
        {state === "replaced" && (write ? "Replaced. Close the report?" : "Replaced.")}
        {state === "failed" && `The download failed.${again}`}
        {state === "refused" && "The download wasn’t imported: it isn’t rated higher than the file that is here."}
      </p>
      {state === "replaced" && write && (
        <BusyButton className="btn btn-primary" busy={actions.busy === r.id && actions.doing === "close"} busyText="Closing" disabled={actions.busy === r.id} aria-label={`Yes, close the report about ${r.title}`} onClick={() => void actions.close(r)}>
          Close report
        </BusyButton>
      )}
      {state === "refused" &&
        (importHref ? (
          <Link className="report-release-import" href={importHref}>
            Import it by hand
          </Link>
        ) : (
          <p>Someone who manages downloads can import it by hand.</p>
        ))}
      {notes.map((note) => (
        <p key={note} className="report-release-note">
          {note}
        </p>
      ))}
    </div>
  );
}
