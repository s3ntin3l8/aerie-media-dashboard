"use client";
// ============================================================
// AERIE — the approval inbox: problem reports and waiting requests
// For people with `approvals` read. On a phone either opens its own
// page; ?request=<id> and ?report=<n> keep the back button working.
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { useListMotion } from "@/components/hooks/useListMotion";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { usePortal } from "@/components/portal/PortalProvider";
import { DeclineDialog } from "@/components/requests/DeclineDialog";
import { useDecisions } from "@/components/requests/useDecisions";
import { AnswerDialog } from "@/components/views/requests/AnswerDialog";
import { ReportDetail } from "@/components/views/requests/ReportDetail";
import { useReportRelease } from "@/components/views/requests/ReportRelease";
import { ReportRow } from "@/components/views/requests/ReportRow";
import { RequestsSwitch } from "@/components/views/requests/RequestsSwitch";
import { useInboxReports } from "@/components/views/requests/useInboxReports";
import { useReportActions } from "@/components/views/requests/useReportActions";
import { useWaiting } from "@/components/views/requests/useWaiting";
import { WaitingDetail } from "@/components/views/requests/WaitingDetail";
import { WaitingRow, type WaitingActions } from "@/components/views/requests/WaitingRow";
import { atLeast } from "@/lib/auth/sections";
import { inboxHeadline } from "@/lib/requests/waitingTypes";
import type { InboxReport } from "@/lib/issues/types";
import { usePeopleSpace } from "@/components/space/usePeopleSpace";
import { askerText } from "@/lib/media/spaceTypes";
import { COVER, PILL, RowPlaceholders } from "@/components/Placeholders";

const inUrl = (name: "request" | "report") => new URLSearchParams(window.location.search).get(name);
const numberOf = (value: string | null) => (value && /^[1-9]\d*$/.test(value) ? Number(value) : undefined);

export function InboxView() {
  const { levels } = usePortal();
  const phone = useIsMobile();
  const listMotion = useListMotion();
  const { data, reload } = useWaiting();
  const decisions = useDecisions(reload);
  const [open, setOpen] = useState<string | null>(null);

  const [report, setReport] = useState<number | undefined>();
  const [answering, setAnswering] = useState<number | null>(null);
  // Asked for by the address, so that one closed long ago is listed too.
  const reports = useInboxReports(report);
  const reportActions = useReportActions(reports.reload);
  const release = useReportRelease(atLeast(levels, "approvals", "write") && atLeast(levels, "library", "write"), reports.reload);

  useEffect(() => {
    const read = () => {
      setOpen(inUrl("request"));
      setReport(numberOf(inUrl("report")));
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const items = data?.items ?? [];
  // Read beside the list, never ahead of it: the sentence appears when the figures are there.
  const sharesSpace = atLeast(levels, "library", "write") && atLeast(levels, "approvals", "read");
  const { data: space } = usePeopleSpace(sharesSpace && items.length > 0);
  const listed = reports.data?.reports ?? [];
  const selected = phone ? items.find((r) => r.id === open) : undefined;
  const selectedReport = phone ? listed.find((r) => r.id === report) : undefined;
  const show = (id: string) => {
    window.history.pushState({ inbox: true }, "", `/requests?request=${encodeURIComponent(id)}`);
    setOpen(id);
  };
  const showReport = (r: InboxReport) => {
    window.history.pushState({ inbox: true }, "", `/requests?report=${r.id}`);
    setReport(r.id);
  };
  // A page opened by its address has nothing of ours to go back to.
  const back = () => {
    if (window.history.state?.inbox) return window.history.back();
    window.history.replaceState(null, "", "/requests");
    setOpen(null);
    setReport(undefined);
  };

  // Decided or deleted, here or elsewhere: its page is gone.
  const gone =
    phone && ((open != null && data?.ok === true && !selected) || (report != null && reports.data?.ok === true && !selectedReport));
  useEffect(() => {
    if (!gone) return;
    window.history.replaceState(null, "", "/requests");
  }, [gone]);

  // With room for the whole list, what the address names is brought into view, once.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (phone) return;
    const name = open ? `request:${open}` : report ? `report:${report}` : null;
    if (!name || shown.current === name) return;
    const row = [...document.querySelectorAll<HTMLElement>("[data-request], [data-report]")].find((el) =>
      open ? el.dataset.request === open : el.dataset.report === String(report),
    );
    if (!row) return;
    shown.current = name;
    row.scrollIntoView({ block: "center" });
  }, [phone, open, report, data, reports.data]);

  const actions: WaitingActions = {
    write: atLeast(levels, "approvals", "write"),
    busy: decisions.busy,
    doing: decisions.doing,
    onApprove: (r) => void decisions.decide(r.id, "approve"),
    onDecline: (r) => decisions.setDeclining({ id: r.id, title: r.title, requesterName: r.requesterName }),
  };
  const openReports = listed.filter((r) => r.state === "open").length;
  const dialog = listed.find((r) => r.id === answering);

  const reportSection = listed.length > 0 && (
    <section key="reports" className="myreq-group inbox-group" aria-labelledby="inbox-wrong">
      <h2 id="inbox-wrong">Something’s wrong with</h2>
      <ul ref={listMotion}>
        {listed.map((r) => (
          <ReportRow
            key={r.id}
            report={r}
            write={actions.write}
            actions={reportActions}
            onAnswer={(x) => setAnswering(x.id)}
            onOpen={phone ? showReport : undefined}
            choose={release.choose}
          />
        ))}
      </ul>
    </section>
  );
  const waitingSection = items.length > 0 && (
    <section key="waiting" className="myreq-group inbox-group" aria-labelledby="inbox-watch">
      <h2 id="inbox-watch">Would like to watch</h2>
      <ul ref={listMotion}>
        {items.map((r) => (
          <WaitingRow key={r.id} request={r} space={askerText(space, r.askerKey)} onOpen={phone ? (x) => show(x.id) : undefined} {...actions} />
        ))}
      </ul>
    </section>
  );

  return (
    <div className="myreq inbox custom-scrollbar">
      {selected ? (
        <WaitingDetail request={selected} space={askerText(space, selected.askerKey)} count={items.length} onBack={back} {...actions} />
      ) : selectedReport ? (
        <ReportDetail report={selectedReport} write={actions.write} actions={reportActions} onBack={back} choose={release.choose} />
      ) : (
        <div className="myreq-page">
          <header className="myreq-head">
            {/* "Nobody is waiting" only once the reports have answered too. */}
            <h1>{inboxHeadline(reports.data || items.length > 0 ? data : null, openReports)}</h1>
            <RequestsSwitch view="waiting" />
          </header>
          {data?.ok && reports.data && items.length === 0 && listed.length === 0 && <p className="myreq-note">What people ask for shows up here when it needs an OK.</p>}
          {reports.data && !reports.data.ok && listed.length === 0 && <p className="myreq-note">The problem reports can’t be read right now.</p>}
          {/* Requests first on a phone, within reach of the thumb. */}
          {phone ? [waitingSection, reportSection] : [reportSection, waitingSection]}
          {(!data || !reports.data) && <RowPlaceholders label={data ? "Loading the problem reports…" : "Loading what is waiting…"} art={COVER} lines={3} tail={PILL} />}
        </div>
      )}
      {decisions.declining && <DeclineDialog key={decisions.declining.id} target={decisions.declining} decisions={decisions} />}
      {dialog && !phone && <AnswerDialog report={dialog} actions={reportActions} onClose={() => setAnswering(null)} />}
      {release.dialog}
    </div>
  );
}
