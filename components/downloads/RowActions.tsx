"use client";
// The buttons of a download, for people with `downloads` write. They fill the
// `actions` and `menu` places of StuckCard and DownloadRow.
import React from "react";
import { RowMenu, type MenuEntry } from "@/components/downloads/RowMenu";
import { Icon } from "@/components/primitives";
import type { DownloadActions } from "@/components/downloads/useDownloadActions";
import { isMovie } from "@/components/downloads/text";
import type { DownloadItem } from "@/lib/media/downloadTypes";

const nameOf = (item: DownloadItem) => (item.subtitle ? `${item.title} ${item.subtitle}` : item.title);

/** Pause or resume, for a download its client has and can still stop or start. */
function pauseControl({ client, state }: DownloadItem) {
  if (!client?.pausable || !["downloading", "queued", "paused"].includes(state)) return null;
  return client.paused ? { label: "Resume", icon: "play_arrow", pause: false } : { label: "Pause", icon: "pause", pause: true };
}

export function stuckSlots(item: DownloadItem, actions: DownloadActions) {
  const busy = actions.busy.has(item.key);
  return {
    actions: (
      <>
        {item.importable && (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => actions.setImporting(item)}>
            {isMovie(item.serviceId) ? "Choose the movie" : "Choose the episode"}
          </button>
        )}
        {item.retryable && (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => actions.remove(item, "block-and-search", true)}>
            Try another release
          </button>
        )}
        <button type="button" className="btn btn-secondary" disabled={busy} aria-label={`Remove ${nameOf(item)}`} onClick={() => actions.setRemoving(item)}>
          Remove
        </button>
      </>
    ),
  };
}

export function rowSlots(item: DownloadItem, actions: DownloadActions, phone: boolean) {
  const busy = actions.busy.has(item.key);
  const pause = pauseControl(item);
  const entries: MenuEntry[] = [{ label: "Remove", icon: "delete", onSelect: () => actions.setRemoving(item) }];
  if (phone && pause) {
    entries.unshift({ label: pause.label, icon: pause.icon, changes: true, onSelect: () => actions.setPaused(item, pause.pause) });
  }
  const menu = <RowMenu name={nameOf(item)} entries={entries} disabled={busy} />;
  const main = item.state === "delayed" && (
    <button type="button" className="btn btn-primary" disabled={busy} onClick={() => actions.start(item)}>
      Start now
    </button>
  );
  // A phone has the menu in the row's corner; a desktop has it beside the main button.
  if (phone) return { menu, actions: main || undefined };
  const toggle = pause && (
    <button
      type="button"
      className="aerie-dl-pause"
      data-changes
      disabled={busy}
      aria-label={`${pause.label} ${nameOf(item)}`}
      title={pause.label}
      onClick={() => actions.setPaused(item, pause.pause)}
    >
      <Icon name={pause.icon} size={20} />
    </button>
  );
  return { actions: <>{main}{toggle}{menu}</> };
}
