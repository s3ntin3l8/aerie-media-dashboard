"use client";
// ============================================================
// AERIE — remove a download: three ways, and the client's copy
// A centred card on a desktop, a bottom sheet on a phone.
// ============================================================
import React, { useState } from "react";
import { PosterTile } from "@/components/primitives";
import { ModalShell } from "@/components/modals/ModalShell";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { isMovie } from "@/components/downloads/text";
import type { DownloadItem, RemoveMode } from "@/lib/media/downloadTypes";

const CHOICES: [RemoveMode, string, string][] = [
  ["block-and-search", "Block it and search again", "Finds a different release"],
  ["block", "Block it", "Never picks this release again"],
  ["remove", "Just remove it", "May be picked again later"],
];

export function RemoveDialog({
  item,
  onClose,
  onRemove,
}: {
  item: DownloadItem;
  onClose: () => void;
  onRemove: (mode: RemoveMode, deleteFromClient: boolean) => void;
}) {
  const [mode, setMode] = useState<RemoveMode>("block-and-search");
  const [fromClient, setFromClient] = useState(true);
  // A hidden service arrives as an alias, which no visible service has: no name.
  const service = useVisibleServices("bare").find((v) => v.id === item.serviceId);
  const where = [item.subtitle, service && `in ${service.name}`].filter(Boolean).join(", ");

  return (
    <ModalShell
      open
      sheet
      onClose={onClose}
      title={`Remove ${item.title}?`}
      width={480}
      footer={
        <div className="aerie-rm-foot btn-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Keep
          </button>
          <button type="button" className="btn btn-secondary aerie-rm-go" onClick={() => onRemove(mode, fromClient)}>
            Remove
          </button>
        </div>
      }
    >
      <div className="aerie-rm">
        <div className="aerie-rm-head">
          <PosterTile art={item.art} kind={isMovie(item.serviceId) ? "movie" : "series"} w={56} />
          <p>{where}</p>
        </div>
        <fieldset>
          <legend className="sr-only">What to do</legend>
          {CHOICES.map(([value, label, hint]) => (
            <label key={value} data-on={mode === value || undefined}>
              <span>
                <strong>{label}</strong>
                <span>{hint}</span>
              </span>
              <input type="radio" name="remove-mode" value={value} checked={mode === value} onChange={() => setMode(value)} />
            </label>
          ))}
        </fieldset>
        <label className="aerie-rm-client">
          <input type="checkbox" checked={fromClient} onChange={(e) => setFromClient(e.target.checked)} />
          Also delete it from {item.clientName ?? "the download client"}
        </label>
      </div>
    </ModalShell>
  );
}
