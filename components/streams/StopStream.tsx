"use client";
// ============================================================
// AERIE — "Stop this stream": the button and its confirmation
// A dialog on a desktop, a bottom sheet on a phone. The dialog keeps
// the stream as it was when it opened: that is what was confirmed, and
// what the server compares before it stops anything.
// ============================================================
import React, { useId, useState } from "react";
import { stopStream } from "@/app/(portal)/streams/actions";
import { Icon } from "@/components/primitives";
import { ModalShell } from "@/components/modals/ModalShell";
import { useRefresh } from "@/components/portal/DataProvider";
import { kindText } from "@/components/streams/StreamItem";
import { MAX_STOP_MESSAGE, shownOf, STOP_MESSAGE, type StopResult } from "@/lib/streams/stop";
import type { NowPlaying } from "@/lib/types";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/request-dialog.css";
import "@/styles/stop-stream.css";

export interface StopTarget {
  s: NowPlaying;
  person: string;
}

export function StopButton({ person, title, onClick }: { person: string; title: string; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-danger stop-stream-button" aria-label={`Stop this stream: ${title}, ${person}`} onClick={onClick}>
      <span aria-hidden="true"><Icon name="stop_circle" size={20} /></span>
      Stop this stream
    </button>
  );
}

export function StopStreamDialog({ target: { s, person }, onClose }: { target: StopTarget; onClose: () => void }) {
  const [message, setMessage] = useState(STOP_MESSAGE);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<StopResult | null>(null);
  const refresh = useRefresh();
  const id = useId();

  const stop = async () => {
    setBusy(true);
    setResult(null);
    try {
      setResult(await stopStream(s.id, shownOf(s), message));
    } catch {
      setResult({ ok: false, message: "The stream could not be stopped. Please try again." });
    }
    setBusy(false);
    refresh();
  };

  return (
    <ModalShell
      open
      sheet
      onClose={onClose}
      title="Stop this stream?"
      width={460}
      footer={
        <div className="reqd-foot">
          {result && !result.ok && (
            <p className="reqd-over" role="alert">
              {result.message}
            </p>
          )}
          {result?.ok ? (
            <button type="button" className="btn btn-primary btn-wide" onClick={onClose}>
              Done
            </button>
          ) : (
            <>
              <BusyButton className="btn btn-danger btn-wide" busy={busy} busyText="Stopping" onClick={() => void stop()}>
                Stop the stream
              </BusyButton>
              <button type="button" className="btn btn-ghost btn-wide" onClick={onClose}>
                Keep playing
              </button>
            </>
          )}
        </div>
      }
    >
      <div className="reqd">
        {result?.ok ? (
          <p className="reqd-note" role="status">{result.message}</p>
        ) : (
          <>
            <p className="stop-stream-what">
              <strong>{person}</strong> is watching <strong>{s.title}</strong> <span>{kindText(s)}</span>
            </p>
            <label className="decline-reason" htmlFor={id}>
              Message
              <textarea id={id} className="input" rows={3} maxLength={MAX_STOP_MESSAGE} value={message} onChange={(e) => setMessage(e.target.value)} />
            </label>
            <p className="reqd-note">{person} sees this message. You can leave it empty.</p>
          </>
        )}
      </div>
    </ModalShell>
  );
}
