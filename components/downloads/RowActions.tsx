"use client";
// The buttons of a download, for people with `downloads` write. They fill the
// `actions` and `menu` places of StuckCard and DownloadRow.
import React from "react";
import { RowMenu, type MenuEntry } from "@/components/downloads/RowMenu";
import type { DownloadActions } from "@/components/downloads/useDownloadActions";
import type { DownloadItem } from "@/lib/media/downloadTypes";

const nameOf = (item: DownloadItem) => (item.subtitle ? `${item.title} ${item.subtitle}` : item.title);

export function stuckSlots(item: DownloadItem, actions: DownloadActions) {
  const busy = actions.busy.has(item.key);
  return {
    actions: (
      <>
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
  const entries: MenuEntry[] = [{ label: "Remove", icon: "delete", onSelect: () => actions.setRemoving(item) }];
  const menu = <RowMenu name={nameOf(item)} entries={entries} disabled={busy} />;
  const main = item.state === "delayed" && (
    <button type="button" className="btn btn-primary" disabled={busy} onClick={() => actions.start(item)}>
      Start now
    </button>
  );
  // A phone has the menu in the row's corner; a desktop has it beside the main button.
  if (phone) return { menu, actions: main || undefined };
  return { actions: <>{main}{menu}</> };
}
