"use client";
// The buttons of a download, for people with `downloads` write. They fill the
// `actions` and `menu` places of StuckCard and DownloadRow.
import React from "react";
import { RowMenu, type MenuEntry } from "@/components/downloads/RowMenu";
import { Icon } from "@/components/primitives";
import type { DownloadActions } from "@/components/downloads/useDownloadActions";
import { isMovie } from "@/components/downloads/text";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import { BusyButton } from "@/components/BusyButton";

const nameOf = (item: DownloadItem) => (item.subtitle ? `${item.title} ${item.subtitle}` : item.title);

/** Pause or resume, for a download its client has and can still stop or start. */
function pauseControl({ client, state }: DownloadItem) {
  if (!client?.pausable || !["downloading", "queued", "paused"].includes(state)) return null;
  return client.paused ? { label: "Resume", icon: "play_arrow", pause: false } : { label: "Pause", icon: "pause", pause: true };
}

export function stuckSlots(item: DownloadItem, actions: DownloadActions) {
  const busy = actions.busy.has(item.key);
  const doing = actions.acting.get(item.key);
  return {
    actions: (
      <>
        {item.importable && (
          <BusyButton className="btn btn-primary" busy={doing === "import"} busyText="Importing" disabled={busy} onClick={() => actions.setImporting(item)}>
            {isMovie(item.serviceId) ? "Choose the movie" : "Choose the episode"}
          </BusyButton>
        )}
        {item.retryable && (
          <BusyButton className="btn btn-primary" busy={doing === "retry"} busyText="Sending" disabled={busy} onClick={() => actions.remove(item, "block-and-search", true, "retry")}>
            Try another release
          </BusyButton>
        )}
        <BusyButton className="btn btn-secondary" busy={doing === "remove"} busyText="Removing" disabled={busy} aria-label={`Remove ${nameOf(item)}`} onClick={() => actions.setRemoving(item)}>
          Remove
        </BusyButton>
      </>
    ),
  };
}

export function rowSlots(item: DownloadItem, actions: DownloadActions, phone: boolean) {
  const busy = actions.busy.has(item.key);
  const doing = actions.acting.get(item.key);
  const pause = pauseControl(item);
  const entries: MenuEntry[] = [{ label: "Remove", icon: "delete", onSelect: () => actions.setRemoving(item) }];
  if (phone && pause) {
    entries.unshift({ label: pause.label, icon: pause.icon, changes: true, onSelect: () => actions.setPaused(item, pause.pause) });
  }
  const menu = <RowMenu name={nameOf(item)} entries={entries} disabled={busy} busy={doing === "remove" || (phone && doing === "pause")} />;
  const main = item.state === "delayed" && (
    <BusyButton className="btn btn-primary" busy={doing === "start"} busyText="Starting" disabled={busy} onClick={() => actions.start(item)}>
      Start now
    </BusyButton>
  );
  // A phone has the menu in the row's corner; a desktop has it beside the main button.
  if (phone) return { menu, actions: main || undefined };
  const toggle = pause && (
    <BusyButton
      className="aerie-dl-pause"
      data-changes
      busy={doing === "pause"}
      busyText={pause.pause ? "Pausing" : "Resuming"}
      disabled={busy}
      aria-label={`${pause.label} ${nameOf(item)}`}
      title={pause.label}
      onClick={() => actions.setPaused(item, pause.pause)}
    >
      <Icon name={pause.icon} size={20} />
    </BusyButton>
  );
  return { actions: <>{main}{toggle}{menu}</> };
}
