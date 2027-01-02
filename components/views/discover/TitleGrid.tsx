"use client";
// ============================================================
// AERIE — a page's grid of titles to ask for, with "Show more"
// ============================================================
import React, { useState } from "react";
import { BusyButton } from "@/components/BusyButton";
import { useRefresh } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { RequestDialog } from "@/components/requests/RequestDialog";
import { Loading, Skeleton, SkeletonLine } from "@/components/Skeleton";
import { TitleCard, type TitleAnswers } from "@/components/views/discover/TitleRow";
import { usePages } from "@/components/views/discover/usePages";
import { atLeast } from "@/lib/auth/sections";
import { titleKey } from "@/lib/discoverView";
import type { DiscoverItem, RequestStatus } from "@/lib/types";

export const UNAVAILABLE = "This can’t be shown right now, so please try again later.";

export function GridPlaceholder() {
  return (
    <Loading hold label="Loading titles">
      <ul className="disc-row browse-grid">
        {Array.from({ length: 12 }, (_, i) => (
          <li key={i}>
            <div className="disc-cover">
              <Skeleton w="100%" h="100%" />
            </div>
            <div className="disc-name">
              <SkeletonLine w="72%" />
            </div>
            <div className="disc-sub">
              <SkeletonLine w="46%" />
            </div>
          </li>
        ))}
      </ul>
    </Loading>
  );
}

export function TitleGrid({
  url,
  label,
  line,
  empty,
  shown = (items) => items,
}: {
  /** the list's route, with its query */
  url: string;
  label: string;
  line?: TitleAnswers["line"];
  empty: string;
  /** which of the titles read are listed */
  shown?: (items: DiscoverItem[]) => DiscoverItem[];
}) {
  const { levels } = usePortal();
  const refresh = useRefresh();
  const pages = usePages(url);
  const [pick, setPick] = useState<DiscoverItem | null>(null);
  // The lists are cached upstream, so a request made here is remembered here.
  const [sent, setSent] = useState<Record<string, RequestStatus>>({});
  const onRequest = atLeast(levels, "requests", "write") ? setPick : undefined;

  if (pages.loading) return <GridPlaceholder />;
  if (pages.failed) return <p role="alert">{UNAVAILABLE}</p>;
  const items = shown(pages.items);
  const more = pages.hasMore && pages.items.length > 0;
  return (
    <>
      {items.length === 0 ? (
        <p>{empty}</p>
      ) : (
        <ul className="disc-row browse-grid" aria-label={label}>
          {items.map((item) => (
            <TitleCard key={titleKey(item)} item={item} sent={sent} onRequest={onRequest} line={line} />
          ))}
        </ul>
      )}
      {more && (
        <div className="browse-more">
          {pages.moreFailed && <p role="alert">The next titles couldn’t be read.</p>}
          <BusyButton className="btn btn-tonal" busy={pages.busy} busyText="Loading" onClick={() => void pages.more()}>
            Show more
          </BusyButton>
        </div>
      )}
      {pick && (
        <RequestDialog
          target={{ tmdbId: Number(pick.id), kind: pick.kind, title: pick.title, year: pick.year, art: pick.art }}
          onClose={() => setPick(null)}
          onSent={(result) => {
            if (!result.ok) return;
            setSent((s) => ({ ...s, [titleKey(pick)]: result.autoApproved ? "approved" : "pending" }));
            refresh();
          }}
        />
      )}
    </>
  );
}

