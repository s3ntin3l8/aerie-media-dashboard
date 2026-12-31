// ============================================================
// AERIE — cut the snapshot down to what a person may read
// Admins get it unchanged. For everyone else every Snapshot field is
// built by exactly one rule below, from the person's section levels
// and the services they may see (lib/data/redact.ts).
// A field without a rule fails the type check and is left out, and the
// Service and stream rules are ALLOWLISTS, so new fields stay hidden
// until someone deliberately adds them.
// ============================================================
import "server-only";
import type { Snapshot } from "@/lib/data/snapshot";
import { atLeast, type Level, type Section } from "@/lib/auth/sections";
import type { ServiceCheck } from "@/lib/auth/serviceAccess";
import { playbackOf } from "@/lib/streams/playback";
import { hiddenServices, idFor, neutralArtwork, redactRoute, tagFor, withoutHiddenLinks, type Hidden } from "@/lib/data/redact";
import type { AppUser, DiscoverItem, LibraryStat, MediaRequest, NowPlaying, RecentItem, Service, StreamHistoryItem } from "@/lib/types";

/** Must come from the server-side session, never from the request. */
export type Viewer = Pick<AppUser, "id" | "role" | "levels">;

type Rules = { [K in keyof Snapshot]-?: (s: Snapshot, who: Viewer, hidden: Hidden) => Snapshot[K] };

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
  services: (s, who, hidden) => s.services.filter((svc) => !hidden.has(svc.id)).map((svc) => scrubService(svc, who, hidden)),

  // ── streams ──
  // "Own" is `portalUser` (lib/data/streamOwners.ts), never the media server's user name.
  nowPlaying: (s, who, hidden) => {
    const visible = may(who, "streams") ? s.nowPlaying : ownStreams(s, who);
    const streams = may(who, "system", "write") ? visible : visible.map(basicStream);
    return streams.map((np) => redactStream(ownerOnly(np, who), hidden));
  },
  activeStreams: (s, who) => (may(who, "streams") ? s.activeStreams : ownStreams(s, who).length),
  plays24h: needs("plays24h", "streams", []),
  bandwidth: needs("bandwidth", "streams", null),
  topStats: needs("topStats", "streams", null),

  // ── requests ──
  requests: (s, who, hidden) =>
    s.requests
      // `approvals` is everyone's requests, one's own included.
      .filter((r) => may(who, "approvals") || (r.portalUser === who.id && may(who, "requests")))
      .map((r) => withoutHiddenLinks(scrubRequest(r, who), hidden)),
  requestsOk: (s) => s.requestsOk, // harmless: only says whether the read worked
  issues: needs("issues", "approvals", null),
  // Public titles. A person's watchlist is not here: /api/discover/watchlist reads their own.
  discover: (s, _who, hidden) => {
    if (!s.discover) return s.discover;
    const clean = (items: DiscoverItem[]) => items.map((item) => withoutHiddenLinks(item, hidden));
    return {
      trending: clean(s.discover.trending),
      popularMovies: clean(s.discover.popularMovies),
      popularTv: clean(s.discover.popularTv),
      upcomingMovies: clean(s.discover.upcomingMovies),
    };
  },

  // ── library ──
  library: (s, who, hidden) => libraryCards(s.library, who, hidden),
  libraryAll: (s, who, hidden) => libraryCards(s.libraryAll, who, hidden),
  recent: (s, who, hidden) => (may(who, "library") ? s.recent.map((r) => redactRecent(r, hidden)) : []),
  recentAll: (s, who, hidden) => (may(who, "library") ? s.recentAll.map((r) => redactRecent(r, hidden)) : []),
  upcoming: (s, who, hidden) =>
    may(who, "library")
      ? // No path into Radarr/Sonarr for anyone but admins.
        s.upcoming.map(({ deepPath: _deepPath, ...u }) => ({ ...u, id: idFor(u.id, hidden), svc: tagFor(u.svc, hidden) }))
      : [],
  bazarrWanted: (s, who, hidden) => (may(who, "library") && !hidden.has("bazarr") ? s.bazarrWanted : null),
  lazylibrarian: (s, who, hidden) => (may(who, "library") && !hidden.has("lazylibrarian") ? s.lazylibrarian : null),
  listenarr: (s, who, hidden) => (may(who, "library") && !hidden.has("listenarr") ? s.listenarr : null),

  // ── downloads ──
  queue: (s, who, hidden) =>
    may(who, "downloads") ? s.queue.map((q) => ({ ...q, id: idFor(q.id, hidden), svc: tagFor(q.svc, hidden) })) : [],
  downloads: (s, who, hidden) =>
    may(who, "downloads") ? s.downloads.map((d) => ({ ...d, id: idFor(d.id, hidden), svc: tagFor(d.svc, hidden) })) : [],
  queueSource: (s, who, hidden) => (may(who, "downloads") && !hidden.has(s.queueSource) ? s.queueSource : "arr"),
  arrQueueConfigured: (s, who, hidden) =>
    may(who, "downloads") && s.arrQueueConfigured && s.services.some((x) => ARR_QUEUE.includes(x.id) && !hidden.has(x.id)),
  nzbgetConfigured: (s, who, hidden) => may(who, "downloads") && !hidden.has("nzbget") && s.nzbgetConfigured,
  nzbgetStatus: (s, who, hidden) => (may(who, "downloads") && !hidden.has("nzbget") ? s.nzbgetStatus : null),
  qbittorrentConfigured: (s, who, hidden) => may(who, "downloads") && !hidden.has("qbittorrent") && s.qbittorrentConfigured,
  qbittorrent: (s, who, hidden) => (may(who, "downloads") && !hidden.has("qbittorrent") ? s.qbittorrent : null),

  // ── system ──
  // The figures stay; which hidden tool measured them does not.
  metrics: (s, who, hidden) => (may(who, "system", "write") ? hostFigures(s.metrics, s.metricsSource, hidden) : null),
  metricsBySource: (s, who, hidden) => {
    const read = (source: "prometheus" | "beszel") =>
      may(who, "system", "write") && !hidden.has(source) ? visibleMounts(s.metricsBySource[source], hidden) : null;
    return { prometheus: read("prometheus"), beszel: read("beszel") };
  },
  // null: a source they may not see. Without the figures it is a constant that says nothing.
  metricsSource: (s, who, hidden) => {
    if (!may(who, "system", "write")) return "prometheus";
    return s.metricsSource && hidden.has(s.metricsSource) ? null : s.metricsSource;
  },
  prometheusConfigured: (s, who, hidden) => may(who, "system", "write") && !hidden.has("prometheus") && s.prometheusConfigured,
  beszelConfigured: (s, who, hidden) => may(who, "system", "write") && !hidden.has("beszel") && s.beszelConfigured,
  storage: (s, who, hidden) =>
    may(who, "system", "write") ? s.storage.filter((m) => !hidden.mentions(m.path) && !hidden.mentions(m.label)) : [],
  diskForecasts: (s, who, hidden) =>
    may(who, "system", "write") ? s.diskForecasts.filter((f) => !hidden.mentions(f.name)) : [],
  arrHealth: (s, who, hidden) =>
    may(who, "system", "write")
      ? s.arrHealth
          .filter((h) => !hidden.has(h.svc) && !hidden.mentions(h.message) && !hidden.mentions(h.source))
          .map((h) => (hidden.mentions(h.wikiUrl) ? { ...h, wikiUrl: undefined } : h))
      : [],

  // ── admin only ──
  users: adminOnly([]),
  groups: adminOnly([]),
  visibility: adminOnly([]),
  adminGroup: adminOnly(""),
  beszelSystemId: adminOnly(null),
  portainerConfigured: adminOnly(false),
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

/**
 * The snapshot to send to this person. Admins get it as it is. `sees` must come from
 * `getServiceAccess()` for the same server-side session.
 */
export function scrubForMember(s: Snapshot, who: Viewer, sees: ServiceCheck): Snapshot {
  if (who.role === "admin") return s;
  const hidden = hiddenServices(s.services, sees);
  return neutralArtwork(
    Object.fromEntries(SNAPSHOT_FIELDS.map((key) => [key, RULES[key](s, who, hidden)])) as unknown as Snapshot,
  );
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
    user: h.user.split("@")[0],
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

/** The person's own streams: theirs to see whatever their `streams` level is. */
function ownStreams(s: Snapshot, who: Viewer): NowPlaying[] {
  return s.nowPlaying.filter((np) => np.portalUser === who.id);
}

/** No upstream account id for anyone but admins, and no other member's portal id (often their e-mail). */
function ownerOnly({ sourceUserId: _sourceUserId, portalUser, ...np }: NowPlaying, who: Viewer): NowPlaying {
  return portalUser === who.id ? { ...np, portalUser } : np;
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
    tvdbId: np.tvdbId,
    ratingKey: np.ratingKey,
    grandparentRatingKey: np.grandparentRatingKey,
    art: np.art,
    backdrop: np.backdrop,
    user: np.user.split("@")[0], // never someone's e-mail address
    portalUser: np.portalUser, // cut to the person's own by ownerOnly()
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
    // The figures behind it (resolutions, the player's limit) stay on the server.
    playback: playbackOf(np),
    // Required by the type: the values the views already treat as "not reported".
    res: "—",
    bitrate: "0",
    codec: "—",
  };
}

/** Services whose queues feed the *arr source. */
const ARR_QUEUE = ["sonarr", "radarr", "listenarr"];

function redactStream(np: NowPlaying, hidden: Hidden): NowPlaying {
  if (!hidden.has(np.src)) return np;
  // The client app's name ("Plex Web") names the server too.
  const { product: _product, productVersion: _productVersion, ...rest } = np;
  return { ...rest, id: idFor(np.id, hidden), src: tagFor(np.src, hidden) };
}

function redactRecent(r: RecentItem, hidden: Hidden): RecentItem {
  return { ...r, id: idFor(r.id, hidden), source: r.source && tagFor(r.source, hidden) };
}

function hostFigures(metrics: Snapshot["metrics"], source: Snapshot["metricsSource"], hidden: Hidden): Snapshot["metrics"] {
  const shown = visibleMounts(metrics, hidden);
  return shown && source && hidden.has(source) ? { ...shown, instance: null } : shown;
}

/** A mount path can name a service ("/mnt/plex"). */
function visibleMounts(metrics: Snapshot["metrics"], hidden: Hidden): Snapshot["metrics"] {
  if (!metrics?.filesystems) return metrics;
  return { ...metrics, filesystems: metrics.filesystems.filter((f) => !hidden.mentions(f.mount)) };
}

/** A name that is really an e-mail address is cut down to the part before the "@". */
export const nameOnly = (name: string | undefined) => name?.split("@")[0];

function scrubRequest({ requesterEmail: _email, serviceUrl: _serviceUrl, ...r }: MediaRequest, who: Viewer): MediaRequest {
  // Portal ids are often e-mail addresses. Someone else's is swapped for their
  // request account's number, which still groups their requests together.
  const portalUser = r.portalUser !== who.id && r.portalUser?.includes("@") ? `requester-${r.user}` : r.portalUser;
  return { ...r, portalUser, requesterName: nameOnly(r.requesterName) };
}

/** The "Plays 24h" card counts streams, so it follows `streams`, not `library`. */
function libraryCards(cards: LibraryStat[], who: Viewer, hidden: Hidden): LibraryStat[] {
  if (!may(who, "library")) return [];
  return (may(who, "streams") ? cards : cards.filter((c) => c.id !== "plays")).map((c) => ({
    ...c,
    id: idFor(c.id, hidden),
    source: c.source && tagFor(c.source, hidden),
    delta: hidden.mentions(c.delta) ? "" : c.delta,
  }));
}

function scrubService(s: Service, who: Viewer, hidden: Hidden): Service {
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
    centralLabel: hidden.mentions(s.centralLabel) ? undefined : s.centralLabel,
    host: s.host, // the embed iframe needs it
    scheme: s.scheme,
    note: hidden.mentions(s.note) ? "" : s.note,
    status: health ? s.status : "unknown",
    version: figures ? s.version : "",
    uptime: figures ? s.uptime : 0,
    uptime24h: figures ? s.uptime24h : undefined,
    ms: figures ? s.ms : 0,
    beats: figures ? s.beats : new Array<number>(30).fill(-1),
    lastIncidentAt: figures ? s.lastIncidentAt : undefined,
    msHistory: figures ? s.msHistory : [],
    route: figures && s.route ? redactRoute(s.route, hidden) : undefined,
    canRestart: figures ? s.canRestart : undefined,
    // Omitted (admin-only): internalUrl, insecureTls, monitoringKey, lokiQuery,
    // containerName, portainerEndpointId, hasSecret, keyRefused, forwardAuthConfig, authentik
  };
}
