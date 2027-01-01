"use client";
// Asks before an approved request is removed, and says what stays. A sheet on a phone.
import React, { useState } from "react";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { ModalShell } from "@/components/modals/ModalShell";
import { deleteRequest } from "@/app/(portal)/requests/actions";
import type { EarlierRequest } from "@/lib/media/earlierTypes";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/remove-title.css";
import "@/styles/request-dialog.css";

export function RemoveRequestDialog({
  request,
  onClose,
  onRemoved,
}: {
  request: EarlierRequest;
  onClose: () => void;
  onRemoved: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // Named only to those who can see it.
  const system = useVisibleServices("bare").find((v) => v.id === "overseerr");

  const remove = async () => {
    setBusy(true);
    setFailed(null);
    const result = await deleteRequest(request.id).catch(() => ({ ok: false, message: "The request could not be removed. Please try again." }));
    setBusy(false);
    if (result.ok) onRemoved(result.message);
    else setFailed(result.message);
  };

  return (
    <ModalShell
      open
      sheet
      onClose={onClose}
      title={`Remove the request for ${request.title}?`}
      width={480}
      footer={
        <div className="reqd-foot">
          {failed && (
            <p className="reqd-over" role="alert">
              {failed}
            </p>
          )}
          <BusyButton data-changes className="btn btn-wide remove-go" busy={busy} busyText="Removing" onClick={() => void remove()}>
            Remove request
          </BusyButton>
          <button type="button" className="btn btn-secondary btn-wide" onClick={onClose}>
            Keep
          </button>
        </div>
      }
    >
      <div className="reqd">
        <p className="reqd-note">The request goes away{system ? `, in ${system.name} too` : ""}.</p>
        <p className="reqd-note">A download that is already running isn’t stopped.</p>
        <p className="reqd-note">Nothing in the library is deleted.</p>
      </div>
    </ModalShell>
  );
}
