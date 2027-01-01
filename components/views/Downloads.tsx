"use client";
// ============================================================
// AERIE — Downloads: what is stuck and what is on its way
// One tree for desktop and phone (styles/downloads.css). The data
// comes from /api/downloads, which checks `downloads` read.
// ============================================================
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppLink } from "@/components/portal/AppLink";
import { Icon } from "@/components/primitives";
import { usePortal } from "@/components/portal/PortalProvider";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { atLeast } from "@/lib/auth/sections";
import { useListMotion } from "@/components/hooks/useListMotion";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { useDownloads } from "@/components/downloads/useDownloads";
import { useDownloadActions } from "@/components/downloads/useDownloadActions";
import { rowSlots, stuckSlots } from "@/components/downloads/RowActions";
import { RemoveDialog } from "@/components/downloads/RemoveDialog";
import { ImportDialog } from "@/components/downloads/ImportDialog";
import { ImportAllDialog } from "@/components/downloads/ImportAllDialog";
import { ImportAllStatus } from "@/components/downloads/ImportAllStatus";
import { StuckGroup, groupStuck } from "@/components/downloads/StuckGroup";
import { useImportLink } from "@/components/downloads/useImportLink";
import { DownloadRow, StuckCard } from "@/components/downloads/DownloadParts";
import { fmtSpeed, headline, isMovie } from "@/components/downloads/text";
import type { DownloadItem, Downloads as Queue } from "@/lib/media/downloadTypes";
import { PILL, RowPlaceholders, SMALL_COVER } from "@/components/Placeholders";

type Kind = "all" | "movies" | "series";
const KINDS: [Kind, string][] = [["all", "All"], ["movies", "Movies"], ["series", "Series"]];

/** What the listed downloads fetch per second, not everything their clients do. */
const totalSpeed = (items: DownloadItem[]) => items.reduce((sum, i) => sum + (i.client?.speedBps ?? 0), 0);

const matches = (item: DownloadItem, kind: Kind, text: string) =>
  (kind === "all" || isMovie(item.serviceId) === (kind === "movies")) &&
  (!text || `${item.title} ${item.release}`.toLowerCase().includes(text));

/** Radarr or Sonarr didn't answer: its downloads are missing from the list. */
function MissingSources({ sources }: { sources: Queue["sources"] }) {
  const visible = useVisibleServices("bare");
  const { role } = usePortal();
  return sources
    .filter((s) => !s.ok)
    .map((s) => {
      // A hidden service arrives as an alias, which no visible service has: no name, no link.
      const service = visible.find((v) => v.id === s.id);
      return (
        <p key={s.id} className="aerie-dl-notice">
          <span aria-hidden="true"><Icon name="link_off" size={18} /></span>
          {service ? (
            <span>
              <strong>{s.name} isn’t responding,</strong> so its downloads are missing here
              {role === "admin" && s.error ? ` (it ${s.error})` : ""}.
            </span>
          ) : (
            <span>The {isMovie(s.id) ? "movie" : "series"} downloads are missing here right now.</span>
          )}
          {service && <AppLink app={s.id}>Open {s.name}</AppLink>}
        </p>
      );
    });
}

export function Downloads() {
  const { data, failed, reload } = useDownloads();
  const { role, levels } = usePortal();
  const mayChange = atLeast(levels, "downloads", "write");
  const actions = useDownloadActions(reload);
  useImportLink(data, mayChange, actions.setImporting);
  const { settle } = actions.bulk;
  useEffect(() => {
    if (data) settle(data);
  }, [data, settle]);
  const phone = useIsMobile();
  const listMotion = useListMotion();
  const [kind, setKind] = useState<Kind>("all");
  const [query, setQuery] = useState("");

  const items = data?.items ?? [];
  const sources = data?.sources ?? [];
  const unreadable = data ? sources.length > 0 && sources.every((s) => !s.ok) && items.length === 0 : failed;
  const unconfigured = data !== null && sources.length === 0;
  const title = unreadable
    ? "Downloads can’t be read right now."
    : unconfigured
      ? "Downloads aren’t set up yet."
      : data
        ? headline(items)
        : "Downloads";

  const text = query.trim().toLowerCase();
  const shown = items.filter((i) => matches(i, kind, text));
  const stuck = shown.filter((i) => i.state === "attention");
  const onWay = shown.filter((i) => i.state !== "attention");
  const downloading = items.filter((i) => i.state === "downloading").length;
  const counts = data && sources.length > 0 && !unreadable ? `${downloading} downloading, ${data.importedToday} finished today` : null;
  const speed = totalSpeed(items);
  const rate = speed ? fmtSpeed(speed) : null;

  return (
    <div className="aerie-dl custom-scrollbar" data-phone={phone || undefined} data-write={mayChange || undefined}>
      <header className="aerie-dl-head">
        <h1>{title}</h1>
        {counts && !phone && (
          <p className="aerie-dl-total">
            {rate && <strong>{rate}</strong>}
            <span>{counts}</span>
          </p>
        )}
        {data?.slowed && <p className="aerie-dl-slowed" role="status">Slower, because someone is watching</p>}
      </header>

      {!data && failed && <p className="aerie-dl-empty" role="status">Trying again in a moment.</p>}
      {!data && !failed && <RowPlaceholders label="Looking for downloads…" art={SMALL_COVER} tail={PILL} />}
      {unconfigured &&
        (role === "admin" ? (
          <p className="aerie-dl-empty">
            Add Radarr or Sonarr with its API key to see downloads here. <Link href="/admin">Open Settings</Link>
          </p>
        ) : (
          <p className="aerie-dl-empty">There is nothing to show here yet.</p>
        ))}
      <MissingSources sources={sources} />

      {data && items.length === 0 && !unconfigured && !unreadable && (
        <p className="aerie-dl-empty">What gets downloaded next shows up here.</p>
      )}

      {items.length > 0 && (
        <div className="aerie-dl-filters">
          <div role="group" aria-label="Show">
            {KINDS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>
                {label}
              </button>
            ))}
          </div>
          <input type="search" aria-label="Filter by title or release" placeholder="Filter by title or release" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      )}
      {items.length > 0 && shown.length === 0 && <p className="aerie-dl-empty">No download matches the filter.</p>}

      {mayChange && <ImportAllStatus bulk={actions.bulk} />}

      {stuck.length > 0 && (
        <section aria-labelledby="dl-stuck">
          <h2 id="dl-stuck">Stuck</h2>
          <ul ref={listMotion} className="aerie-dl-cards">
            {groupStuck(stuck).map((entry) => {
              const card = (i: DownloadItem) => (
                <StuckCard key={i.key} item={i} phone={phone} busy={actions.busy.has(i.key)} {...(mayChange && stuckSlots(i, actions))} />
              );
              if (!("items" in entry)) return card(entry);
              return (
                <StuckGroup
                  key={entry.key}
                  items={entry.items}
                  busy={entry.items.every((i) => actions.busy.has(i.key))}
                  card={card}
                  {...(mayChange && {
                    onImportAll: () => actions.bulk.open(entry.items.filter((i) => !actions.busy.has(i.key))),
                    disabled: actions.bulk.running || entry.items.every((i) => actions.busy.has(i.key)),
                    // Only this run: one still importing after an earlier one stays busy, its button doesn't.
                    importing: entry.items.some((i) => actions.bulk.sent.has(i.key)),
                  })}
                />
              );
            })}
          </ul>
        </section>
      )}

      {onWay.length > 0 && (
        <section aria-labelledby="dl-way">
          <div className="aerie-dl-section">
            <h2 id="dl-way">On their way</h2>
            {phone && rate && <span>{rate}</span>}
          </div>
          {!phone && (
            <div className="aerie-dl-columns" aria-hidden="true">
              <span>Title</span>
              <span>Quality</span>
              <span>Progress</span>
            </div>
          )}
          <ul ref={listMotion} className="aerie-dl-list">
            {onWay.map((i) => (
              <DownloadRow key={i.key} item={i} phone={phone} busy={actions.busy.has(i.key)} {...(mayChange && rowSlots(i, actions, phone))} />
            ))}
          </ul>
        </section>
      )}

      {mayChange && actions.removing && (
        <RemoveDialog
          item={actions.removing}
          onClose={() => actions.setRemoving(null)}
          onRemove={(mode, fromClient) => actions.remove(actions.removing!, mode, fromClient)}
        />
      )}
      {mayChange && actions.importing && (
        <ImportDialog
          item={actions.importing}
          onClose={() => actions.setImporting(null)}
          onImport={(choices) => actions.importFiles(actions.importing!, choices)}
        />
      )}
      {mayChange && actions.bulk.opened && (
        <ImportAllDialog items={actions.bulk.opened} onClose={actions.bulk.close} onImport={(jobs) => void actions.bulk.start(jobs)} />
      )}
    </div>
  );
}
