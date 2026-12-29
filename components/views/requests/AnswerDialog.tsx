"use client";
// Answering a report from the list.
import React from "react";
import { ModalShell } from "@/components/modals/ModalShell";
import { useAnswerForm } from "@/components/views/requests/AnswerForm";
import { Complaint } from "@/components/views/requests/ReportParts";
import type { ReportActions } from "@/components/views/requests/useReportActions";
import type { InboxReport } from "@/lib/issues/types";
import "@/styles/request-dialog.css";

export function AnswerDialog({ report, actions, onClose }: { report: InboxReport; actions: ReportActions; onClose: () => void }) {
  const form = useAnswerForm(report, actions, onClose);
  return (
    <ModalShell
      open
      sheet
      onClose={onClose}
      title={`Answer ${report.reporterName}`}
      sub={report.title}
      width={480}
      footer={
        <div className="reqd-foot">
          {form.problem}
          {form.buttons}
        </div>
      }
    >
      <div className="reqd">
        <Complaint report={report} />
        {form.field}
        <p className="reqd-note">{report.reporterName} will read this.</p>
      </div>
    </ModalShell>
  );
}
