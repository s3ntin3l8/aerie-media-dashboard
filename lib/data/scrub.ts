// ============================================================
// AERIE — cut the snapshot down to what a person may read
// Admins get it unchanged. For everyone else every Snapshot field is
// built by exactly one rule below, from the person's section levels.
// A field without a rule fails the type check and is left out, and the
// Service and stream rules are ALLOWLISTS, so new fields stay hidden
// until someone deliberately adds them.
// ============================================================
import "server-only";
import type { Snapshot } from "@/lib/data/snapshot";
import { atLeast, type Level, type Section } from "@/lib/auth/sections";
import type { AppUser, DiscoverItem, LibraryStat, MediaRequest, NowPlaying, Service, StreamHistoryItem } from "@/lib/types";

/** Must come from the server-side session, never from the request. */
export type Viewer = Pick<AppUser, "id" | "role" | "levels">;

type Rules = { [K in keyof Snapshot]-?: (s: Snapshot, who: Viewer) => Snapshot[K] };

const may = (who: Viewer, section: Section, level: Level = "read") => atLeast(who.levels, section, level);

/** Forward the field when the person has the level, else its empty value. */
function needs<K extends keyof Snapshot>(key: K, section: Section, empty: Snapshot[K], level: Level = "read") {
  return (s: Snapshot, who: Viewer): Snapshot[K] => (may(who, section, level) ? s[key] : empty);
}

/** Never sent to anyone but admins. */
function adminOnly<T>(empty: T) {
  return (): T => empty;
}

const RULES: Rules = {
  services: (s, who) => s.services.map((svc) => scrubService(svc, who)),

  // ── streams ──
  // `user` is the media server's user name, not a portal id, so "own" normally
  // matches nothing until the two accounts can be linked.
  nowPlaying: (s, who) => {
    const visible = may(who, "streams") ? s.nowPlaying : ownStreams(s, who);
    return may(who, "system", "write") ? visible : visible.map(basicStream);
  },
  activeStreams: (s, who) => (may(who, "streams") ? s.activeStreams : ownStreams(s, who).length),
  plays24h: needs("plays24h", "streams", []),
  bandwidth: needs("bandwidth", "streams", null),
  topStats: needs("topStats", "streams", null),

  // ── requests ──
  requests: (s, who) =>
    s.requests
      // `approvals` is everyone's requests, one's own included.
      .filter((r) => may(who, "approvals") || (r.portalUser === who.id && may(who, "requests")))
      .map((r) => scrubRequest(r, who)),
  requestsOk: (s) => s.requestsOk, // harmless: only says whether the read worked
  requestCounts: needs("requestCounts", "approvals", null),
  issues: needs("issues", "approvals", null),
  // Public titles, except the Plex watchlist: that is the administrator's own.
  discover: (s) =>
    s.discover && {
      trending: s.discover.trending.map(withoutServiceUrl),
      popularMovies: s.discover.popularMovies.map(withoutServiceUrl),
      popularTv: s.discover.popularTv.map(withoutServiceUrl),
      upcomingMovies: s.discover.upcomingMovies.map(withoutServiceUrl),
      watchlist: [],
    },

  // ── library ──
  library: (s, who) => libraryCards(s.library, who),
  libraryAll: (s, who) => libraryCards(s.libraryAll, who),
  recent: needs("recent", "library", []),
  recentAll: needs("recentAll", "library", []),
  upcoming: needs("upcoming", "library", []),
  bazarrWanted: needs("bazarrWanted", "library", null),
  lazylibrarian: needs("lazylibrarian", "library", null),
  listenarr: needs("listenarr", "library", null),

  // ── downloads ──
  queue: needs("queue", "downloads", []),
  downloads: needs("downloads", "downloads", []),
  queueSource: needs("queueSource", "downloads", "nzbget"),
  arrQueueConfigured: needs("arrQueueConfigured", "downloads", false),
  nzbgetConfigured: needs("nzbgetConfigured", "downloads", false),
  nzbgetStatus: needs("nzbgetStatus", "downloads", null),
  qbittorrentConfigured: needs("qbittorrentConfigured", "downloads", false),
  qbittorrent: needs("qbittorrent", "downloads", null),

  // ── system ──
  metrics: needs("metrics", "system", null, "write"),
  metricsBySource: needs("metricsBySource", "system", { prometheus: null, beszel: null }, "write"),
  metricsSource: needs("metricsSource", "system", "prometheus", "write"),
  prometheusConfigured: needs("prometheusConfigured", "system", false, "write"),
  beszelConfigured: needs("beszelConfigured", "system", false, "write"),
  storage: needs("storage", "system", [], "write"),
  arrHealth: needs("arrHealth", "system", [], "write"),
  portainerConfigured: needs("portainerConfigured", "system", false, "write"),

  // ── admin only ──
  users: adminOnly([]),
  groups: adminOnly([]),
  visibility: adminOnly([]),
  adminGroup: adminOnly(""),
  beszelSystemId: adminOnly(null),
  traefikDiscovered: adminOnly([]),
  traefikDismissed: adminOnly([]),
  traefikInstances: adminOnly([]),
  traefikConfigured: adminOnly(false),
  authentikConfigured: adminOnly(false),
  lokiConfigured: adminOnly(false),
  wizarr: adminOnly(null),
  prowlarr: adminOnly(null),
  agregarr: adminOnly(null),
  nzbhydra: adminOnly(null),
};

/** Every Snapshot field that has a rule (tests compare this with a real snapshot). */
export const SNAPSHOT_FIELDS = Object.keys(RULES) as (keyof Snapshot)[];

/** The snapshot to send to this person. Admins get it as it is. */
export function scrubForMember(s: Snapshot, who: Viewer): Snapshot {
  if (who.role === "admin") return s;
  return Object.fromEntries(SNAPSHOT_FIELDS.map((key) => [key, RULES[key](s, who)])) as unknown as Snapshot;
}

/** A Radarr/Sonarr address is never sent to anyone but admins. */
export function withoutServiceUrl({ serviceUrl: _serviceUrl, ...item }: DiscoverItem): DiscoverItem {
  return item;
}

/** One Tautulli history entry for someone without `system` write: no IP address, player or bitrate. */
export function basicHistoryItem(h: StreamHistoryItem): StreamHistoryItem {
  return {
    id: h.id,
    title: h.title,
    parentTitle: h.parentTitle,
    grandparentTitle: h.grandparentTitle,
    kind: h.kind,
    year: h.year,
    thumb: h.thumb,
    ratingKey: h.ratingKey,
    user: h.user,
    started: h.started,
    stopped: h.stopped,
    duration: h.duration,
    pausedCounter: h.pausedCounter,
    mediaIndex: h.mediaIndex,
    parentMediaIndex: h.parentMediaIndex,
    transcodeDecision: h.transcodeDecision,
    watchedStatus: h.watchedStatus,
  };
}

function ownStreams(s: Snapshot, who: Viewer): NowPlaying[] {
  return s.nowPlaying.filter((np) => np.user === who.id);
}

/** What a stream carries for someone without `system` write. */
function basicStream(np: NowPlaying): NowPlaying {
  const home = np.local === true || np.location === "lan";
  const away = !home && (np.local === false || Boolean(np.location));
  return {
    id: np.id,
    title: np.title,
    kind: np.kind,
    year: np.year,
    ep: np.ep,
    season: np.season,
    episode: np.episode,
    airDate: np.airDate,
    contentRating: np.contentRating,
    genres: np.genres,
    summary: np.summary,
    narrator: np.narrator,
    chapter: np.chapter,
    tmdbId: np.tmdbId,
    ratingKey: np.ratingKey,
    grandparentRatingKey: np.grandparentRatingKey,
    art: np.art,
    backdrop: np.backdrop,
    user: np.user,
    userAvatar: np.userAvatar,
    // Which media server: already part of the artwork address, and widgets filter on it.
    src: np.src,
    device: np.device,
    location: home ? "lan" : away ? "wan" : undefined,
    local: home ? true : away ? false : undefined,
    pos: np.pos,
    dur: np.dur,
    paused: np.paused,
    play: np.play,
    // Required by the type: the values the views already treat as "not reported".
    res: "—",
    bitrate: "0",
    codec: "—",
  };
}

/** A name that is really an e-mail address is cut down to the part before the "@". */
const nameOnly = (name: string | undefined) => name?.split("@")[0];

function scrubRequest({ requesterEmail: _email, serviceUrl: _serviceUrl, ...r }: MediaRequest, who: Viewer): MediaRequest {
  // Portal ids are often e-mail addresses. Someone else's is swapped for their
  // request account's number, which still groups their requests together.
  const portalUser = r.portalUser !== who.id && r.portalUser?.includes("@") ? `requester-${r.user}` : r.portalUser;
  return { ...r, portalUser, requesterName: nameOnly(r.requesterName) };
}

/** The "Plays 24h" card counts streams, so it follows `streams`, not `library`. */
function libraryCards(cards: LibraryStat[], who: Viewer): LibraryStat[] {
  if (!may(who, "library")) return [];
  return may(who, "streams") ? cards : cards.filter((c) => c.id !== "plays");
}

function scrubService(s: Service, who: Viewer): Service {
  const health = may(who, "system");
  const figures = may(who, "system", "write");
  // Explicit allowlist — new Service fields are hidden until deliberately added here.
  return {
    id: s.id,
    name: s.name,
    cat: s.cat,
    icon: s.icon,
    logoSlug: s.logoSlug,
    embeddable: s.embeddable,
    keepAlive: s.keepAlive,
    active: s.active,
    central: s.central,
    centralLabel: s.centralLabel,
    host: s.host, // the embed iframe needs it
    scheme: s.scheme,
    note: s.note,
    status: health ? s.status : "unknown",
    version: figures ? s.version : "",
    uptime: figures ? s.uptime : 0,
    uptime24h: figures ? s.uptime24h : undefined,
    ms: figures ? s.ms : 0,
    beats: figures ? s.beats : new Array<number>(30).fill(-1),
    lastIncidentAt: figures ? s.lastIncidentAt : undefined,
    msHistory: figures ? s.msHistory : [],
    route: figures ? s.route : undefined,
    canRestart: figures ? s.canRestart : undefined,
    // Omitted (admin-only): internalUrl, insecureTls, monitoringKey, lokiQuery,
    // containerName, portainerEndpointId, hasSecret, forwardAuthConfig, authentik
  };
}
