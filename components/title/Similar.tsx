"use client";
// ============================================================
// AERIE — "More like this", at the end of a title's page
// Read once the page is there. Some of the titles may not be in
// the library, so they can be asked for from here.
// ============================================================
import React, { useState } from "react";
import { useRefresh } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { useFeed } from "@/components/hooks/useFeed";
import { RequestDialog } from "@/components/requests/RequestDialog";
import { TitleRow } from "@/components/views/discover/TitleRow";
import { atLeast } from "@/lib/auth/sections";
import { titleKey } from "@/lib/discoverView";
import type { TitleKind } from "@/lib/media/titleTypes";
import type { DiscoverItem, RequestStatus } from "@/lib/types";
import "@/styles/discover.css";
import "@/styles/similar.css";

function Ask({ pick, onClose, onSent }: { pick: DiscoverItem; onClose: () => void; onSent: (status: RequestStatus) => void }) {
  const refresh = useRefresh();
  return (
    <RequestDialog
      target={{ tmdbId: Number(pick.id), kind: pick.kind, title: pick.title, year: pick.year, art: pick.art }}
      onClose={onClose}
      onSent={(result) => {
        if (!result.ok) return;
        onSent(result.autoApproved ? "approved" : "pending");
        refresh();
      }}
    />
  );
}

/** `id` is the page's own: a TMDB id for a movie, a TVDB id for a series. */
export function Similar({ kind, id }: { kind: TitleKind; id: number }) {
  const { levels } = usePortal();
  const { items } = useFeed<DiscoverItem>(`/api/media/${kind}/${id}/similar`, true);
  const [pick, setPick] = useState<DiscoverItem | null>(null);
  const [sent, setSent] = useState<Record<string, RequestStatus>>({});
  const write = atLeast(levels, "requests", "write");
  if (items.length === 0) return null;
  return (
    <div className="disc-sections title-similar">
      <TitleRow id="similar" title="More like this" items={items} sent={sent} onRequest={write ? setPick : undefined} />
      {pick && <Ask pick={pick} onClose={() => setPick(null)} onSent={(status) => setSent((s) => ({ ...s, [titleKey(pick)]: status }))} />}
    </div>
  );
}
