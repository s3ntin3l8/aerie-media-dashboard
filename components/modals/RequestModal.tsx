"use client";
// ============================================================
// AERIE — a look at a title (opened from the dashboard)
// Asking for a title is components/requests/RequestDialog.tsx;
// approving and declining are in components/views/requests/.
// ============================================================
import React from "react";
import { useRouter } from "next/navigation";
import type { DiscoverItem, DiscoverState } from "@/lib/types";
import { Pill } from "@/components/primitives";
import { ModalShell } from "@/components/modals/ModalShell";
import { MediaDetailBody } from "@/components/modals/MediaDetailBody";
import { MediaLinks } from "@/components/modals/MediaLinks";
import { useMediaArrDetail, arrBadges, ArrQuality } from "@/components/modals/ArrDetailSection";
import { mediaLinks, linkCtxFromServices } from "@/lib/media/links";
import { useData } from "@/components/portal/DataProvider";
import { REQ_TONE as RQ_TONE, REQ_LABEL as RQ_LABEL } from "@/lib/display";

const REQ_C = "var(--originator-court)";

function StateBadge({ state }: { state: DiscoverState | null }) {
  if (!state) return null;
  if (state === "partial") return <Pill tone="originator-court">Partly available</Pill>;
  return <Pill tone={RQ_TONE[state]}>{RQ_LABEL[state]}</Pill>;
}

function InfoStep({ pick, serviceLinks }: { pick: DiscoverItem; serviceLinks?: React.ReactNode }) {
  const detail = useMediaArrDetail({ kind: pick.kind, tmdbId: Number(pick.id) || undefined, arrId: pick.arrId });
  const arrB = arrBadges(detail);
  const badges = pick.state || arrB ? (
    <>
      {pick.state && <StateBadge state={pick.state} />}
      {arrB}
    </>
  ) : undefined;
  return (
    <div style={{ padding: "18px 20px 22px" }}>
      <MediaDetailBody
        title={pick.title}
        kind={pick.kind}
        art={pick.art}
        showTitle
        serviceLinks={serviceLinks}
        meta={[pick.kind === "series" ? "Series" : "Movie", String(pick.year)]}
        rating={pick.rating}
        badges={badges}
        genres={detail?.genres}
        overview={pick.overview || undefined}
      >
        <ArrQuality kind={pick.kind} detail={detail} available={pick.state === "available" || pick.state === "partial"} />
      </MediaDetailBody>
    </div>
  );
}

// The header follows the title's availability.
const HEADER: Record<string, { title: string; sub: string }> = {
  available: { title: "Available", sub: "Ready to watch." },
  partial: { title: "Partly available", sub: "Some episodes are ready to watch." },
  approved: { title: "Requested", sub: "In the queue — available soon." },
  processing: { title: "Requested", sub: "In the queue — available soon." },
  pending: { title: "Requested", sub: "Pending approval." },
  declined: { title: "Request declined", sub: "This request was declined." },
  failed: { title: "Request failed", sub: "This request failed to process." },
};

export function RequestModal({ item, onClose }: { item: DiscoverItem; onClose: () => void }) {
  const { services } = useData();
  const router = useRouter();

  // State-aware "open in" links (#27) — embed targets navigate the in-app embed.
  const links = mediaLinks(
    { kind: item.kind, state: item.state, tmdbId: Number(item.id) || undefined, plexUrl: item.plexUrl, jellyfinItemId: item.jellyfinItemId, serviceUrl: item.serviceUrl },
    linkCtxFromServices(services),
  );
  const openServiceInApp = (svc: string, at?: string) => router.push(at ? `/s/${svc}?at=${encodeURIComponent(at)}` : `/s/${svc}`);
  const header = (item.state && HEADER[item.state]) || { title: "Details", sub: "See if it’s already here." };

  return (
    <ModalShell
      open
      onClose={onClose}
      accent={REQ_C}
      icon="playlist_add"
      title={header.title}
      sub={header.sub}
      width={560}
      footer={
        <>
          {/* Watch actions (Plex/Jellyfin) sit on the left wherever the item is watchable. */}
          <MediaLinks links={links.filter((l) => l.role === "watch")} onOpenService={openServiceInApp} />
          <button onClick={onClose} className="btn btn-primary btn-sm" style={{ marginLeft: "auto" }}>
            Close
          </button>
        </>
      }
    >
      <InfoStep pick={item} serviceLinks={<MediaLinks links={links.filter((l) => l.role === "service")} onOpenService={openServiceInApp} />} />
    </ModalShell>
  );
}
