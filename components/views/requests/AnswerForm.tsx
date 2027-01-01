"use client";
// The answer's text and what can be done with the report. The buttons come from the caller's
// layout: a dialog's foot on a desktop, the bottom of the report's own page on a phone.
import React, { useId, useState } from "react";
import type { ReportActions } from "@/components/views/requests/useReportActions";
import { MAX_ANSWER, type InboxReport } from "@/lib/issues/types";
import { BusyButton } from "@/components/BusyButton";

export function useAnswerForm(report: InboxReport, actions: ReportActions, onSent?: () => void) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const open = report.state === "open";
  const written = text.trim();
  const busy = actions.busy === report.id;

  const finish = async (sent: ReturnType<ReportActions["answer"]>) => {
    setError(null);
    const result = await sent;
    if (!result) return;
    // Sent already: it must not go out again with the next try.
    if (result.ok || result.answered) setText("");
    if (result.ok) onSent?.();
    else setError(result.message);
  };

  const field = (
    <label className="decline-reason" htmlFor={id}>
      Your answer
      <textarea id={id} className="input" rows={3} maxLength={MAX_ANSWER} value={text} onChange={(e) => setText(e.target.value)} />
    </label>
  );
  const problem = error && (
    <p className="reqd-over" role="alert">
      {error}
    </p>
  );
  const buttons = (
    <div className="inbox-actions">
      <BusyButton className="btn btn-primary" busy={busy && actions.doing === "answer"} busyText="Sending" disabled={busy || !written} onClick={() => void finish(actions.answer(report, written))}>
        Send answer
      </BusyButton>
      {open ? (
        <BusyButton className="btn btn-secondary" busy={busy && actions.doing === "close"} busyText="Closing" disabled={busy} onClick={() => void finish(actions.close(report, written || undefined))}>
          {written ? "Send and close" : "Close report"}
        </BusyButton>
      ) : (
        <BusyButton className="btn btn-secondary" busy={busy && actions.doing === "reopen"} busyText="Opening again" disabled={busy} onClick={() => void finish(actions.reopen(report))}>
          Open again
        </BusyButton>
      )}
    </div>
  );
  return { field, problem, buttons };
}
