"use client";
// ============================================================
// AERIE — the dashboard's discover panels (trending, popular,
// upcoming, watchlist). Moved verbatim out of components/panels.tsx;
// the shared shell still lives there (one-way import; no cycle).
// ============================================================
import React from "react";
import type { DiscoverItem, DiscoverState } from "@/lib/types";
import { useData } from "@/components/portal/DataProvider";
import { useFeed } from "@/components/hooks/useFeed";
import { Icon, Pill, PosterTile } from "@/components/primitives";
import { Empty, FlowGrid, PanelShell, PosterStrip } from "@/components/panels";

// ── DISCOVER PANEL (trending / popular / upcoming from Overseerr) ──
export type DiscoverFeed = "trending" | "popularMovies" | "popularTv" | "upcomingMovies" | "watchlist";

export function DiscoverFeedPanel({
  feed,
  fill,
  limit,
  title,
  onRequest,
}: {
  feed: DiscoverFeed;
  fill?: boolean;
  limit?: number;
  title?: string;
  onRequest?: (item: DiscoverItem) => void;
}) {
  const { discover } = useData();
  // A watchlist is the signed-in person's own, read from its own route.
  const watchlist = useFeed<DiscoverItem>("/api/discover/watchlist", feed === "watchlist");
  const META: Record<DiscoverFeed, { icon: string; accent: string; defaultTitle: string; emptyLine: string }> = {
    trending:      { icon: "trending_up",   accent: "var(--originator-court)", defaultTitle: "Trending Now",      emptyLine: "No trending data yet" },
    popularMovies: { icon: "movie",          accent: "var(--originator-court)", defaultTitle: "Popular Movies",    emptyLine: "No popular movies yet" },
    popularTv:     { icon: "live_tv",        accent: "var(--originator-court)", defaultTitle: "Popular TV Shows",  emptyLine: "No popular shows yet" },
    upcomingMovies:{ icon: "event_upcoming", accent: "var(--originator-court)", defaultTitle: "Coming Soon",       emptyLine: "No upcoming releases" },
    watchlist:     { icon: "bookmarks",      accent: "var(--primary)",           defaultTitle: "Your Watchlist",    emptyLine: "Watchlist is empty" },
  };
  const m = META[feed];
  const items = feed === "watchlist" ? watchlist.items : (discover?.[feed] ?? []);
  return (
    <DiscoverPanel
      items={items}
      fill={fill}
      limit={limit}
      title={title && title.length > 0 ? title : m.defaultTitle}
      icon={m.icon}
      accent={m.accent}
      emptyLine={m.emptyLine}
      emptySub={feed === "watchlist" ? "Titles you add to your watchlist appear here." : undefined}
      onRequest={onRequest}
    />
  );
}

const DISCOVER_STATE_TONE: Partial<Record<DiscoverState, string>> = {
  partial: "originator-court",
  available: "originator-own",
  approved: "originator-court",
  pending: "amber",
  processing: "primary",
};
const DISCOVER_STATE_LABEL: Partial<Record<DiscoverState, string>> = {
  partial: "Partly here",
  available: "In library",
  approved: "Approved",
  pending: "Requested",
  processing: "Processing",
};

export function DiscoverPanel({
  items,
  fill,
  limit,
  title,
  icon,
  accent,
  emptyLine,
  emptySub = "Configure Overseerr to see this feed.",
  onRequest,
}: {
  emptySub?: string;
  items: DiscoverItem[];
  fill?: boolean;
  limit?: number;
  title: string;
  icon: string;
  accent: string;
  emptyLine: string;
  onRequest?: (item: DiscoverItem) => void;
}) {
  const displayItems = limit != null ? items.slice(0, limit) : items;
  return (
    <PanelShell fill={fill} title={title} icon={icon} accent={accent}>
      {displayItems.length === 0 ? (
        <Empty icon={icon} line={emptyLine} sub={emptySub} />
      ) : (
        (() => {
          const renderItem = (d: DiscoverItem) => {
            const requestable = !d.state || (d.state !== "available" && d.state !== "partial" && d.state !== "approved");
            const viewable = !!d.state && !requestable;
            const tone = d.state ? DISCOVER_STATE_TONE[d.state] : undefined;
            const label = d.state ? DISCOVER_STATE_LABEL[d.state] : undefined;
            return (
              <div
                key={d.id}
                style={{ width: 76, flexShrink: 0, cursor: onRequest ? "pointer" : "default" }}
                onClick={() => onRequest && onRequest(d)}
                title={d.title}
              >
                <div style={{ position: "relative" }}>
                  <PosterTile title={d.title} kind={d.kind} cat="request" w={76} art={d.art} showTitle>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)" }}>{d.year || ""}</div>
                    {tone && label && (
                      <Pill tone={tone} style={{ fontSize: 8.5, padding: "1px 5px", marginTop: 3, width: "100%", textAlign: "center", display: "block" }}>{label}</Pill>
                    )}
                  </PosterTile>
                  {onRequest && !d.state && (
                    <div style={{ position: "absolute", top: 3, right: 3, background: "color-mix(in srgb, var(--surface-container) 75%, transparent)", borderRadius: "50%", width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="add" size={15} color="var(--originator-court)" />
                    </div>
                  )}
                  {onRequest && viewable && (
                    <div style={{ position: "absolute", top: 3, right: 3, background: "color-mix(in srgb, var(--surface-container) 75%, transparent)", borderRadius: "50%", width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="info" size={14} color="var(--on-surface-variant)" />
                    </div>
                  )}
                </div>
              </div>
            );
          };
          return fill
            ? <FlowGrid items={displayItems} itemW={76} itemH={168} render={renderItem} />
            : <PosterStrip>{displayItems.map(renderItem)}</PosterStrip>;
        })()
      )}
    </PanelShell>
  );
}
