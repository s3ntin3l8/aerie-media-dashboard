"use client";
// Why a request is declined: a suggestion or free text. The person who asked reads it.
import React, { useId, useState } from "react";
import { ModalShell } from "@/components/modals/ModalShell";
import type { DecisionTarget, Decisions } from "@/components/requests/useDecisions";
import { MAX_REASON, REASON_SUGGESTIONS } from "@/lib/requests/waitingTypes";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/request-dialog.css";

export function DeclineDialog({ target, decisions }: { target: DecisionTarget; decisions: Decisions }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const close = () => decisions.setDeclining(null);
  const busy = decisions.busy === target.id;

  const send = async () => {
    setError(null);
    const result = await decisions.decide(target.id, "decline", reason);
    if (result && !result.ok && !result.decided) setError(result.message);
  };

  return (
    <ModalShell
      open
      sheet
      onClose={close}
      title={`Decline ${target.title}`}
      width={480}
      footer={
        <div className="reqd-foot">
          {error && (
            <p className="reqd-over" role="alert">
              {error}
            </p>
          )}
          <BusyButton className="btn btn-primary btn-wide" busy={busy} busyText="Declining" disabled={!reason.trim()} onClick={() => void send()}>
            Decline
          </BusyButton>
        </div>
      }
    >
      <div className="reqd">
        <div className="decline-suggestions">
          {REASON_SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="btn btn-secondary" aria-pressed={reason === s} onClick={() => setReason(s)}>
              {s}
            </button>
          ))}
        </div>
        <label className="decline-reason" htmlFor={id}>
          Reason
          <textarea id={id} className="input" rows={3} maxLength={MAX_REASON} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <p className="reqd-note">
          {target.requesterName ?? "The person who asked"} will read this. {reason.length} of {MAX_REASON} characters.
        </p>
      </div>
    </ModalShell>
  );
}
