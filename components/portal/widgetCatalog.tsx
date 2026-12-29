"use client";
// ============================================================
// AERIE — widget catalog (registry for the modular homescreen)
// Maps each widget `type` to its size bounds + a render(ctx, settings) that
// returns the REAL, fill-aware panel/widget for a grid tile.
//
// The catalog is a SUPERSET of the classic hard-coded home: every
// panel that used to render there is here (so nothing is lost), plus
// the new modular widgets (Bandwidth, Clock, Shortcuts, Announcements).
// "Top Streamers" reuses the existing Tautulli-backed LeaderboardPanel.
// ============================================================
import React from "react";
import type { Role, Service, DiscoverItem, UpcomingItem, MediaKind } from "@/lib/types";
import type { Capability } from "@/lib/widgets/capabilities";
import { compactAll, findSlot, type Tile, type WidgetMeta } from "@/components/portal/gridLayout";
import {
  CentralServices,
  LibraryStats,
  ServiceTiles,
  StatusPanel,
  MyRequestsPanel,
  RecentlyAdded,
  UpcomingPanel,
  LeaderboardPanel,
  QueuePanel,
  DownloadsPanel,
  StoragePanel,
} from "@/components/panels";
import { DiscoverFeedPanel } from "@/components/panels/discover";
import { NowPlayingPanel } from "@/components/panels/streams";
import { BandwidthWidget, ClockWidget, ShortcutsWidget, AnnouncementsWidget, WizarrWidget, IndexersWidget, AgregarrWidget, BazarrWidget, BooksWidget, DownloadClientWidget, HostStatsWidget, HealthWidget, ActivityWidget } from "@/components/widgets";

// Context handed to every widget's render() — navigation + actions wired by Home.
export interface WidgetCtx {
  role: Role;
  onNavigate: (path: string) => void;
  /** False for a page this person may not open, so no "see all" link leads there. */
  canOpen?: (path: string) => boolean;
  onOpenService: (s: Service) => void;
  onAct?: (id: string, action: "approve" | "decline") => void;
  onRequest?: (item: DiscoverItem) => void;
  onSelectUpcoming?: (item: UpcomingItem) => void;
  /** Open the detail modal for a library item (Now Playing / Recently Added). */
  onSelectMedia?: (hint: { kind: MediaKind; tmdbId?: number; grandparentRatingKey?: string }) => void;
}

const seeAll = (c: WidgetCtx, path: string) =>
  c.canOpen && !c.canOpen(path) ? undefined : () => c.onNavigate(path);

export type WidgetSettingSpec =
  | { key: string; label: string; type: "count"; hint?: string; default?: number; min?: number; max?: number }
  | { key: string; label: string; type: "select"; hint?: string; default?: string; options: { value: string; label: string }[] }
  | { key: string; label: string; type: "source"; hint?: string; capability: Capability }
  | { key: string; label: string; type: "text"; hint?: string; default?: string }
  | { key: string; label: string; type: "toggle"; hint?: string; default?: boolean }
  | { key: string; label: string; type: "links"; hint?: string }
  | { key: string; label: string; type: "serviceIds"; hint?: string }
  | { key: string; label: string; type: "libraryIds"; hint?: string };

export interface ShortcutLink { label: string; url: string; icon?: string }

export interface CatalogEntry extends WidgetMeta {
  name: string;
  icon: string;
  accent: string;
  group: string;
  desc: string;
  defaultW: number;
  defaultH: number;
  adminOnly?: boolean;
  settings?: WidgetSettingSpec[];
  /** Snap h to the nearest "clean" height (complete content rows, no clipping). Called on resize release. */
  snapH?: (h: number) => number;
  render: (ctx: WidgetCtx, settings: Record<string, unknown>) => React.ReactNode;
}

// Snaps a grid height unit to the minimum h that fits exactly N complete poster rows without
// clipping. Formula: inner = 44h − 71, rowsFit = floor((inner + gap) / (itemH + gap)).
// Used by all FlowGrid poster widgets so resize always lands on a clean boundary.
function posterSnapH(h: number, minH: number, itemH = 155): number {
  const CELL = 44, OVERHEAD = 71, GAP = 12; // overhead = header(33) + padY*2(24) + formula-offset(14)
  const inner = CELL * h - OVERHEAD;
  const rows = Math.max(1, Math.floor((inner + GAP) / (itemH + GAP)));
  const targetInner = rows * itemH + (rows - 1) * GAP;
  const targetPx = targetInner + OVERHEAD;
  return Math.max(minH, Math.ceil(targetPx / CELL));
}

function parseLinks(raw: unknown): ShortcutLink[] {
  try { return JSON.parse(String(raw ?? "[]")) as ShortcutLink[]; } catch { return []; }
}

export const WIDGET_CATALOG: Record<string, CatalogEntry> = {
  centralServices: {
    type: "centralServices", name: "Central Services", icon: "verified", accent: "var(--originator-own)", group: "Overview",
    desc: "Big-figure uptime + heartbeat for your core streaming services.",
    defaultW: 12, defaultH: 6, minW: 5, minH: 4, maxW: 12, maxH: 10,
    render: (c, _s) => <CentralServices fill onOpen={c.onOpenService} onAll={seeAll(c, "/system")} />,
  },
  libraryStats: {
    type: "libraryStats", name: "Library Stats", icon: "video_library", accent: "var(--primary)", group: "Overview",
    desc: "Movie, show and music counts with weekly deltas.",
    defaultW: 12, defaultH: 3, minW: 3, minH: 2, maxW: 12, maxH: 4,
    settings: [
      { key: "source", label: "Data source", type: "source", capability: "library", hint: "Auto prefers Plex (Tautulli), then Jellyfin." },
      { key: "libraryIds", label: "Visible cards", type: "libraryIds", hint: "All on by default — toggle off to hide." },
    ],
    render: (_c, s) => <LibraryStats fill visibleIds={s.libraryIds as string | undefined} source={s.source as string | undefined} />,
  },
  nowPlaying: {
    type: "nowPlaying", name: "Now Playing", icon: "play_circle", accent: "var(--primary)", group: "Streaming",
    desc: "Live sessions — progress, device, codec and transcode state.",
    defaultW: 8, defaultH: 11, minW: 4, minH: 5, maxW: 12, maxH: 18,
    settings: [
      { key: "source", label: "Data source", type: "source", capability: "nowPlaying", hint: "Auto shows every media server." },
    ],
    render: (c, s) => <NowPlayingPanel fill role={c.role} onAll={seeAll(c, "/streams")} onSelect={c.onSelectMedia} source={s.source as string | undefined} />,
  },
  serviceTiles: {
    type: "serviceTiles", name: "Services", icon: "apps", accent: "var(--on-surface-variant)", group: "Services",
    desc: "Launcher grid of every service with status and latency.",
    defaultW: 8, defaultH: 8, minW: 3, minH: 4, maxW: 12, maxH: 18,
    settings: [
      { key: "serviceIds", label: "Show only", type: "serviceIds", hint: "All on by default — toggle off to hide." },
    ],
    render: (c, s) => <ServiceTiles fill onOpen={c.onOpenService} onAll={seeAll(c, "/system")} serviceIds={s.serviceIds as string | undefined} />,
  },
  status: {
    type: "status", name: "System Status", icon: "favorite", accent: "var(--originator-own)", group: "Monitoring",
    desc: "Per-service uptime — heartbeat strip per monitored service.",
    defaultW: 4, defaultH: 9, minW: 3, minH: 4, maxW: 12, maxH: 18,
    render: (c, _s) => <StatusPanel fill onAll={seeAll(c, "/system")} />,
  },
  myRequests: {
    type: "myRequests", name: "Requests", icon: "bookmark_added", accent: "var(--originator-court)", group: "Requests",
    desc: "Your requests — or the pending approval queue for admins.",
    defaultW: 4, defaultH: 8, minW: 3, minH: 4, maxW: 12, maxH: 16,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "limit", label: "Items to show", type: "count", min: 3, max: 15, hint: "Auto = 5 items" },
      { key: "view", label: "View mode", type: "select", options: [
        { value: "", label: "Auto (by role)" },
        { value: "mine", label: "My requests" },
        { value: "queue", label: "Approval queue" },
      ]},
      { key: "dense", label: "Compact rows", type: "toggle", hint: "Reduce row padding for a denser list" },
    ],
    render: (c, s) => <MyRequestsPanel fill role={c.role} onAll={seeAll(c, "/requests")} onAct={c.onAct} limit={s.limit != null ? Number(s.limit) : undefined} view={s.view as string | undefined} dense={s.dense as boolean | undefined} title={s.title as string | undefined} />,
  },
  recentlyAdded: {
    type: "recentlyAdded", name: "Recently Added", icon: "new_releases", accent: "var(--primary)", group: "Streaming",
    desc: "Newest titles across your libraries.",
    defaultW: 4, defaultH: 6, minW: 5, minH: 5, maxW: 12, maxH: 16,
    snapH: (h) => posterSnapH(h, 5, 150),
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "source", label: "Data source", type: "source", capability: "recent", hint: "Auto prefers Plex (Tautulli), then Jellyfin." },
      { key: "limit", label: "Items to show", type: "count", min: 3, max: 24, hint: "Auto = show all matching items" },
      { key: "mediaKind", label: "Filter by type", type: "select", options: [
        { value: "", label: "All types" },
        { value: "movie", label: "Movies" },
        { value: "series", label: "TV Shows" },
        { value: "track", label: "Music" },
      ]},
    ],
    render: (c, s) => <RecentlyAdded fill limit={s.limit != null ? Number(s.limit) : undefined} mediaKind={s.mediaKind as string | undefined} title={s.title as string | undefined} source={s.source as string | undefined} onSelect={c.onSelectMedia} />,
  },
  upcoming: {
    type: "upcoming", name: "Coming Soon", icon: "event_upcoming", accent: "var(--originator-court)", group: "Streaming",
    desc: "Upcoming releases from your *arr calendars (next 7 days).",
    defaultW: 12, defaultH: 6, minW: 4, minH: 6, maxW: 12, maxH: 14,
    snapH: (h) => posterSnapH(h, 6, 150),
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "limit", label: "Items to show", type: "count", min: 3, max: 30, hint: "Auto = up to 20 items" },
      { key: "window", label: "Time window", type: "select", default: "7", options: [
        { value: "7", label: "Next 7 days" },
        { value: "14", label: "Next 14 days" },
        { value: "30", label: "Next 30 days" },
      ]},
    ],
    render: (c, s) => <UpcomingPanel fill limit={s.limit != null ? Number(s.limit) : undefined} window={s.window ? Number(s.window) : undefined} title={s.title as string | undefined} onSelect={c.onSelectUpcoming} />,
  },
  leaderboard: {
    type: "leaderboard", name: "Top Streamers", icon: "leaderboard", accent: "var(--originator-own)", group: "Monitoring",
    desc: "Most active users and titles this week (Tautulli).",
    defaultW: 4, defaultH: 7, minW: 3, minH: 4, maxW: 8, maxH: 14,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "limit", label: "Users to show", type: "count", min: 3, max: 15, hint: "Auto = show all" },
    ],
    render: (_c, s) => <LeaderboardPanel fill limit={s.limit != null ? Number(s.limit) : undefined} title={s.title as string | undefined} />,
  },
  bandwidth: {
    type: "bandwidth", name: "Bandwidth", icon: "speed", accent: "var(--primary)", group: "Monitoring",
    desc: "Live streaming throughput plus host network rates.",
    defaultW: 8, defaultH: 6, minW: 4, minH: 4, maxW: 12, maxH: 10,
    render: (_c, _s) => <BandwidthWidget fill />,
  },
  hostStats: {
    type: "hostStats", name: "Host Stats", icon: "memory", accent: "var(--primary)", group: "Monitoring", adminOnly: true,
    desc: "Host CPU, memory, disk, network and uptime from Prometheus or Beszel.",
    defaultW: 8, defaultH: 4, minW: 4, minH: 3, maxW: 12, maxH: 8,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "source", label: "Data source", type: "source", capability: "metrics", hint: "Auto uses the active metrics source." },
      { key: "showCpu", label: "CPU", type: "toggle", default: true },
      { key: "showMemory", label: "Memory", type: "toggle", default: true },
      { key: "showDisk", label: "Disk", type: "toggle", default: true },
      { key: "showNet", label: "Network", type: "toggle", default: true },
      { key: "showLoad", label: "System load", type: "toggle", default: true },
      { key: "showUptime", label: "Uptime", type: "toggle", default: true },
    ],
    render: (_c, s) => <HostStatsWidget fill source={s.source as string | undefined} title={s.title as string | undefined} showCpu={s.showCpu as boolean} showMemory={s.showMemory as boolean} showDisk={s.showDisk as boolean} showNet={s.showNet as boolean} showLoad={s.showLoad as boolean} showUptime={s.showUptime as boolean} />,
  },
  storage: {
    type: "storage", name: "Storage", icon: "hard_drive", accent: "var(--amber)", group: "Monitoring", adminOnly: true,
    desc: "Per-mount disk usage from your *arr download clients.",
    defaultW: 4, defaultH: 6, minW: 3, minH: 3, maxW: 8, maxH: 12,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "limit", label: "Mounts to show", type: "count", min: 3, max: 20, hint: "Auto = show all mounts" },
    ],
    render: (_c, s) => <StoragePanel fill limit={s.limit != null ? Number(s.limit) : undefined} title={s.title as string | undefined} />,
  },
  serviceWarnings: {
    type: "serviceWarnings", name: "Service Warnings", icon: "warning", accent: "var(--amber)", group: "Monitoring", adminOnly: true,
    desc: "Health warnings and errors from Sonarr, Radarr and Listenarr.",
    defaultW: 4, defaultH: 5, minW: 3, minH: 3, maxW: 12, maxH: 12,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "limit", label: "Warnings to show", type: "count", min: 3, max: 30, hint: "Auto = show all warnings" },
    ],
    render: (_c, s) => <HealthWidget fill limit={s.limit != null ? Number(s.limit) : undefined} title={s.title as string | undefined} />,
  },
  activity: {
    type: "activity", name: "24h Activity", icon: "show_chart", accent: "var(--primary)", group: "Monitoring",
    desc: "Plays over the last 24 hours (Tautulli).",
    defaultW: 4, defaultH: 5, minW: 3, minH: 3, maxW: 8, maxH: 8,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
    ],
    render: (_c, s) => <ActivityWidget fill title={s.title as string | undefined} />,
  },
  queue: {
    type: "queue", name: "Download Queue", icon: "downloading", accent: "var(--originator-third-party)", group: "Automation", adminOnly: true,
    desc: "Active Sonarr / Radarr downloads with progress and ETA.",
    defaultW: 8, defaultH: 6, minW: 4, minH: 3, maxW: 12, maxH: 12,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "limit", label: "Items per page", type: "count", min: 3, max: 20, hint: "Auto = fit to card height" },
      { key: "dense", label: "Compact rows", type: "toggle", hint: "Reduce row padding for a denser list" },
    ],
    render: (_c, s) => <QueuePanel fill limit={s.limit != null ? Number(s.limit) : undefined} dense={s.dense as boolean | undefined} title={s.title as string | undefined} />,
  },
  downloads: {
    type: "downloads", name: "Recently Downloaded", icon: "download_done", accent: "var(--originator-third-party)", group: "Automation", adminOnly: true,
    desc: "Recently grabbed / imported downloads from *arr history.",
    defaultW: 8, defaultH: 6, minW: 4, minH: 3, maxW: 12, maxH: 12,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "limit", label: "Items per page", type: "count", min: 3, max: 20, hint: "Auto = fit to card height" },
      { key: "dense", label: "Compact rows", type: "toggle", hint: "Reduce row padding for a denser list" },
    ],
    render: (_c, s) => <DownloadsPanel fill limit={s.limit != null ? Number(s.limit) : undefined} dense={s.dense as boolean | undefined} title={s.title as string | undefined} />,
  },
  shortcuts: {
    type: "shortcuts", name: "Shortcuts", icon: "bolt", accent: "var(--primary)", group: "Overview",
    desc: "Custom quick-launch links — configure them via the widget settings gear.",
    defaultW: 4, defaultH: 5, minW: 3, minH: 3, maxW: 12, maxH: 10,
    settings: [
      { key: "links", label: "Quick-launch links", type: "links", hint: "Each link opens in a new tab" },
    ],
    render: (_c, s) => <ShortcutsWidget fill links={parseLinks(s.links)} />,
  },
  announcements: {
    type: "announcements", name: "Announcements", icon: "campaign", accent: "var(--amber)", group: "Overview",
    desc: "Broadcast notices and maintenance windows (configurable soon).",
    defaultW: 4, defaultH: 6, minW: 3, minH: 3, maxW: 12, maxH: 12,
    render: (_c, _s) => <AnnouncementsWidget fill />,
  },
  wizarr: {
    type: "wizarr", name: "Wizarr Invites", icon: "person_add", accent: "var(--primary)", group: "Services", adminOnly: true,
    desc: "User and invite counts from Wizarr — total users, pending and expired invites.",
    defaultW: 4, defaultH: 4, minW: 3, minH: 3, maxW: 8, maxH: 6,
    render: (_c, _s) => <WizarrWidget fill />,
  },
  indexers: {
    type: "indexers", name: "Indexers", icon: "search", accent: "var(--originator-third-party)", group: "Automation", adminOnly: true,
    desc: "Indexer health and grab/query stats from Prowlarr or NZBHydra2.",
    defaultW: 3, defaultH: 5, minW: 3, minH: 3, maxW: 8, maxH: 6,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "source", label: "Data source", type: "source", capability: "indexers", hint: "Auto prefers Prowlarr, then NZBHydra2." },
    ],
    render: (_c, s) => <IndexersWidget fill source={s.source as string | undefined} title={s.title as string | undefined} />,
  },
  agregarr: {
    type: "agregarr", name: "Collections", icon: "collections", accent: "var(--originator-court)", group: "Automation", adminOnly: true,
    desc: "Agregarr Plex collections — total, pending sync, and live sync progress.",
    defaultW: 3, defaultH: 4, minW: 3, minH: 4, maxW: 8, maxH: 7,
    render: (_c, _s) => <AgregarrWidget fill />,
  },
  bazarr: {
    type: "bazarr", name: "Subtitles", icon: "subtitles", accent: "var(--primary)", group: "Automation", adminOnly: true,
    desc: "Bazarr wanted (missing) subtitle counts for episodes and movies.",
    defaultW: 3, defaultH: 5, minW: 3, minH: 3, maxW: 8, maxH: 6,
    render: (_c, _s) => <BazarrWidget fill />,
  },
  books: {
    type: "books", name: "Books", icon: "menu_book", accent: "var(--originator-third-party)", group: "Automation",
    desc: "Book & audiobook pipeline stats from LazyLibrarian or Listenarr.",
    defaultW: 4, defaultH: 4, minW: 3, minH: 3, maxW: 8, maxH: 6,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "source", label: "Data source", type: "source", capability: "books", hint: "Auto prefers LazyLibrarian, then Listenarr." },
      { key: "showBooks", label: "Books / audiobooks total", type: "toggle", default: true },
      { key: "showAuthors", label: "Authors", type: "toggle", default: true },
      { key: "showWanted", label: "Wanted", type: "toggle", default: true },
      { key: "showMonitored", label: "Monitored (Listenarr)", type: "toggle", default: true },
      { key: "showSnatched", label: "Snatched (LazyLibrarian)", type: "toggle", default: false },
    ],
    render: (_c, s) => <BooksWidget fill source={s.source as string | undefined} title={s.title as string | undefined} showBooks={s.showBooks as boolean} showAuthors={s.showAuthors as boolean} showWanted={s.showWanted as boolean} showMonitored={s.showMonitored as boolean} showSnatched={s.showSnatched as boolean} />,
  },
  downloadClient: {
    type: "downloadClient", name: "Download Client", icon: "downloading", accent: "var(--originator-third-party)", group: "Automation",
    desc: "Global download stats from qBittorrent or NZBGet — speeds, counts and status.",
    defaultW: 4, defaultH: 4, minW: 3, minH: 3, maxW: 8, maxH: 6,
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank to use the default title" },
      { key: "source", label: "Data source", type: "source", capability: "downloadClient", hint: "Auto prefers qBittorrent, then NZBGet." },
      { key: "showDown", label: "Download speed", type: "toggle", default: true },
      { key: "showUp", label: "Upload speed (qBittorrent)", type: "toggle", default: true },
      { key: "showActive", label: "Active torrents (qBittorrent)", type: "toggle", default: true },
      { key: "showSeeding", label: "Seeding (qBittorrent)", type: "toggle", default: true },
      { key: "showTotal", label: "Total torrents (qBittorrent)", type: "toggle", default: true },
      { key: "showRemaining", label: "Remaining (NZBGet)", type: "toggle", default: true },
      { key: "showDownloaded", label: "Downloaded (NZBGet)", type: "toggle", default: true },
      { key: "showPostJobs", label: "Post-processing (NZBGet)", type: "toggle", default: true },
    ],
    render: (_c, s) => <DownloadClientWidget fill source={s.source as string | undefined} title={s.title as string | undefined} showDown={s.showDown as boolean} showUp={s.showUp as boolean} showActive={s.showActive as boolean} showSeeding={s.showSeeding as boolean} showTotal={s.showTotal as boolean} showRemaining={s.showRemaining as boolean} showDownloaded={s.showDownloaded as boolean} showPostJobs={s.showPostJobs as boolean} />,
  },
  clock: {
    type: "clock", name: "Clock & Uptime", icon: "schedule", accent: "var(--primary)", group: "Overview",
    desc: "Local time, date and monitored-host uptime.",
    defaultW: 2, defaultH: 5, minW: 2, minH: 3, maxW: 6, maxH: 6,
    render: (_c, _s) => <ClockWidget fill />,
  },
  trendingMedia: {
    type: "trendingMedia", name: "Trending Now", icon: "trending_up", accent: "var(--originator-court)", group: "Requests",
    desc: "Trending movies and TV shows from TMDB — click to request.",
    defaultW: 8, defaultH: 6, minW: 4, minH: 6, maxW: 12, maxH: 10,
    snapH: (h) => posterSnapH(h, 6),
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank for default" },
      { key: "limit", label: "Items to show", type: "count", min: 3, max: 20, hint: "Auto = 20" },
    ],
    render: (c, s) => <DiscoverFeedPanel fill feed="trending" onRequest={c.onRequest} limit={s.limit != null ? Number(s.limit) : undefined} title={s.title as string | undefined} />,
  },
  popularMovies: {
    type: "popularMovies", name: "Popular Movies", icon: "movie", accent: "var(--originator-court)", group: "Requests",
    desc: "Popular movies on TMDB right now — click to request.",
    defaultW: 6, defaultH: 6, minW: 4, minH: 6, maxW: 12, maxH: 10,
    snapH: (h) => posterSnapH(h, 6),
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank for default" },
      { key: "limit", label: "Items to show", type: "count", min: 3, max: 20, hint: "Auto = 20" },
    ],
    render: (c, s) => <DiscoverFeedPanel fill feed="popularMovies" onRequest={c.onRequest} limit={s.limit != null ? Number(s.limit) : undefined} title={s.title as string | undefined} />,
  },
  popularTv: {
    type: "popularTv", name: "Popular TV Shows", icon: "live_tv", accent: "var(--originator-court)", group: "Requests",
    desc: "Popular TV shows on TMDB right now — click to request.",
    defaultW: 6, defaultH: 6, minW: 4, minH: 6, maxW: 12, maxH: 10,
    snapH: (h) => posterSnapH(h, 6),
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank for default" },
      { key: "limit", label: "Items to show", type: "count", min: 3, max: 20, hint: "Auto = 20" },
    ],
    render: (c, s) => <DiscoverFeedPanel fill feed="popularTv" onRequest={c.onRequest} limit={s.limit != null ? Number(s.limit) : undefined} title={s.title as string | undefined} />,
  },
  upcomingMovies: {
    type: "upcomingMovies", name: "Coming Soon", icon: "event_upcoming", accent: "var(--originator-court)", group: "Requests",
    desc: "Upcoming movie releases from TMDB — click to request.",
    defaultW: 6, defaultH: 6, minW: 4, minH: 6, maxW: 12, maxH: 10,
    snapH: (h) => posterSnapH(h, 6),
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank for default" },
      { key: "limit", label: "Items to show", type: "count", min: 3, max: 20, hint: "Auto = 20" },
    ],
    render: (c, s) => <DiscoverFeedPanel fill feed="upcomingMovies" onRequest={c.onRequest} limit={s.limit != null ? Number(s.limit) : undefined} title={s.title as string | undefined} />,
  },
  watchlist: {
    type: "watchlist", name: "Your Watchlist", icon: "bookmarks", accent: "var(--primary)", group: "Requests",
    desc: "Titles from your own watchlist — click to request anything not already available.",
    defaultW: 6, defaultH: 6, minW: 4, minH: 6, maxW: 12, maxH: 10,
    snapH: (h) => posterSnapH(h, 6),
    settings: [
      { key: "title", label: "Card title", type: "text", hint: "Leave blank for default" },
      { key: "limit", label: "Items to show", type: "count", min: 3, max: 50, hint: "Auto = 50" },
    ],
    render: (c, s) => <DiscoverFeedPanel fill feed="watchlist" onRequest={c.onRequest} limit={s.limit != null ? Number(s.limit) : undefined} title={s.title as string | undefined} />,
  },
};

const META_FALLBACK: WidgetMeta = { type: "__unknown", minW: 2, minH: 2, maxW: 12, maxH: 24 };

export function widgetMeta(type: string): WidgetMeta {
  return WIDGET_CATALOG[type] ?? { ...META_FALLBACK, type };
}

/** All setting specs for a widget type; empty array if none. */
export function widgetSettings(type: string): WidgetSettingSpec[] {
  return WIDGET_CATALOG[type]?.settings ?? [];
}

/** True if the widget type has any configurable settings. */
export function hasSettings(type: string): boolean {
  return widgetSettings(type).length > 0;
}

/**
 * Merge stored per-tile settings over each spec's default.
 * Returns a plain object — render() functions read from it.
 * Keys absent from raw fall back to the spec's default (or undefined).
 */
export function resolveSettings(
  type: string,
  raw?: Record<string, string | number | boolean>
): Record<string, unknown> {
  const specs = widgetSettings(type);
  const out: Record<string, unknown> = {};
  for (const spec of specs) {
    const stored = raw?.[spec.key];
    // Treat empty string (saved "auto") or missing value as "use default"
    const def = "default" in spec ? (spec as { default?: unknown }).default : undefined;
    out[spec.key] = stored !== undefined && stored !== "" ? stored : def;
  }
  return out;
}

// Default arrangement — mirrors the classic hard-coded home, authored on the
// 12-col grid (non-overlapping so admin sees it verbatim; members get the
// admin-only tiles stripped and the rest compacted upward).
const DEFAULT_TILES: Omit<Tile, "uid">[] = [
  { type: "centralServices", x: 0, y: 0,  w: 12, h: 6 },
  { type: "libraryStats",    x: 0, y: 6,  w: 12, h: 3 },
  { type: "upcoming",        x: 0, y: 9,  w: 12, h: 6 },
  { type: "nowPlaying",      x: 0, y: 15, w: 8,  h: 11 },
  { type: "myRequests",      x: 8, y: 15, w: 4,  h: 8 },
  { type: "status",          x: 8, y: 23, w: 4,  h: 9 },
  { type: "serviceTiles",    x: 0, y: 26, w: 8,  h: 8 },
  { type: "leaderboard",     x: 8, y: 32, w: 4,  h: 8 },
  { type: "queue",           x: 0, y: 34, w: 8,  h: 6 },
  { type: "downloads",       x: 0, y: 40, w: 8,  h: 6 },
  { type: "recentlyAdded",   x: 8, y: 40, w: 4,  h: 6 },
];

export function defaultLayout(role: Role): Tile[] {
  const tiles = DEFAULT_TILES.filter((t) => !(WIDGET_CATALOG[t.type]?.adminOnly && role !== "admin")).map((t, i) => ({ uid: `${t.type}-${i}`, ...t }));
  return role === "admin" ? tiles : compactAll(tiles);
}

let __wuidN = 0;
export function newWidgetInstance(type: string): Tile {
  const m = WIDGET_CATALOG[type];
  const h = m.snapH ? Math.min(m.maxH ?? m.defaultH, Math.max(m.minH ?? 1, m.snapH(m.defaultH))) : m.defaultH;
  return { uid: `${type}-${Date.now().toString(36)}-${(__wuidN++).toString(36)}`, type, w: m.defaultW, h, x: 0, y: 0 };
}

// Place a new widget at the first free slot of the given layout.
export function addWidgetToLayout(layout: Tile[], type: string): Tile[] {
  const inst = newWidgetInstance(type);
  const slot = findSlot(layout, inst.w, inst.h);
  inst.x = slot.x;
  inst.y = slot.y;
  return [...layout, inst];
}

// Grouped, RBAC-filtered list for the Add-widget modal.
export function catalogGroups(role: Role): { group: string; items: CatalogEntry[] }[] {
  const groups: Record<string, CatalogEntry[]> = {};
  Object.values(WIDGET_CATALOG).forEach((m) => {
    if (m.adminOnly && role !== "admin") return;
    (groups[m.group] = groups[m.group] || []).push(m);
  });
  const order = ["Overview", "Streaming", "Monitoring", "Services", "Requests", "Automation"];
  return Object.keys(groups)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
    .map((g) => ({ group: g, items: groups[g] }));
}
