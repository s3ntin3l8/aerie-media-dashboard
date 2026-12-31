import { describe, it, expect, beforeEach } from "vitest";
import { forgetRequestStates, isEarlier, myRequestList, standingOf, type Facts } from "@/lib/media/requestStatus";
import { requestGroup, requestKindText, requestStateText, timeLeft } from "@/lib/media/requestStatusTypes";
import type { DownloadItem, Downloads } from "@/lib/media/downloadTypes";
import type { MovieFacts, SeriesFacts } from "@/lib/media/requestFacts";
import type { MediaRequest } from "@/lib/types";

const NOW = Date.parse("2026-10-15T12:00:00Z");
const days = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

const req = (over: Partial<MediaRequest> = {}): MediaRequest => ({
  id: "os-1", title: "Film", kind: "movie", year: 2025, user: "8", status: "processing", requested: "1 Oct", tmdbId: 10, modified: days(-1), ...over,
});
const show = (over: Partial<MediaRequest> = {}) => req({ id: "os-2", kind: "series", tmdbId: 20, arrId: 5, seasons: [1], ...over });

const item = (over: Partial<DownloadItem> = {}): DownloadItem => ({
  key: "radarr:a", serviceId: "radarr", queueIds: [1], title: "Film", release: "Film.2025-SECRET", tmdbId: 10,
  pct: 60, sizeBytes: 100, leftBytes: 40, etaSec: 840, state: "downloading", ...over,
});
const downloads = (items: DownloadItem[] = [], ok = true): Downloads => ({
  items, importedToday: 0, sources: [{ id: "radarr", name: "Radarr", ok }, { id: "sonarr", name: "Sonarr", ok }],
});

const movie = (over: Partial<MovieFacts> = {}) => new Map([[10, { hasFile: false, isAvailable: true, digitalRelease: days(-2), ...over }]]);
const series = (have: number, total: number, over: Record<string, unknown> = { previousAiring: days(-3) }): SeriesFacts[] => [
  { id: 5, tmdbId: 20, seasons: [{ season: 1, have, total, ...over }, { season: 2, have: 0, total: 9 }] },
];
const facts = (over: Partial<Facts> = {}): Facts => ({ movies: movie(), series: series(0, 10), downloads: downloads(), ...over });
const text = (r: MediaRequest, f: Facts = facts()) => requestStateText({ kind: r.kind, ...standingOf(r, f, NOW) });

beforeEach(() => forgetRequestStates());

describe("the table", () => {
  it("waits for an OK", () => expect(text(req({ status: "pending" }))).toBe("Waiting for an OK"));

  it("waits for release, with the date when known", () => {
    expect(text(req(), facts({ movies: movie({ digitalRelease: days(10) }) }))).toBe("Waiting for release, 25 October");
    expect(text(req(), facts({ movies: movie({ digitalRelease: undefined, isAvailable: false, inCinemas: days(20) }) }))).toBe("Waiting for release, 4 November");
    expect(text(req(), facts({ movies: movie({ digitalRelease: undefined, isAvailable: false }) }))).toBe("Waiting for release");
    expect(text(show(), facts({ series: series(0, 8, { nextAiring: days(5) }) }))).toBe("Waiting for release, 20 October");
  });

  it("looks for it while nothing is found, from the release or a later approval", () => {
    expect(text(req())).toBe("Looking for it");
    expect(text(req({ modified: days(-2) }), facts({ movies: movie({ digitalRelease: days(-400) }) }))).toBe("Looking for it");
    // Not in Radarr yet, and no release date to count from.
    expect(text(req({ modified: days(-90) }), facts({ movies: new Map() }))).toBe("Looking for it");
  });

  it("says it is hard to find 7 days after release", () => {
    const old = req({ modified: days(-20) });
    expect(text(old, facts({ movies: movie({ digitalRelease: days(-8) }) }))).toBe("Hard to find. We keep looking.");
    expect(text(old, facts({ movies: movie({ digitalRelease: days(-6) }) }))).toBe("Looking for it");
    expect(text(show({ modified: days(-20) }), facts({ series: series(0, 8, { previousAiring: days(-9) }) }))).toBe("Hard to find. We keep looking.");
  });

  it("downloads, with the time left", () => {
    const standing = standingOf(req(), facts({ downloads: downloads([item()]) }), NOW);
    expect(standing).toMatchObject({ state: "downloading", pct: 60, etaSec: 840 });
    expect(text(req(), facts({ downloads: downloads([item()]) }))).toBe("Downloading, 14 minutes left");
    expect(text(req(), facts({ downloads: downloads([item({ state: "queued", etaSec: undefined })]) }))).toBe("Downloading");
  });

  it("matches a download by service and title, not by title id alone", () => {
    expect(text(req(), facts({ downloads: downloads([item({ serviceId: "sonarr" })]) }))).toBe("Looking for it");
  });

  it("takes longer than expected when the download is stuck, or could not be handed on", () => {
    for (const state of ["attention", "paused"] as const) expect(text(req(), facts({ downloads: downloads([item({ state })]) }))).toBe("Taking longer than expected");
    expect(text(req({ status: "failed" }))).toBe("Taking longer than expected");
  });

  it("counts the episodes of the requested seasons", () => {
    const standing = standingOf(show(), facts({ series: series(6, 10) }), NOW);
    expect(standing).toMatchObject({ state: "partial", episodes: { have: 6, total: 10 }, seasonDetails: [{ season: 1, have: 6, total: 10 }] });
    expect(text(show(), facts({ series: series(6, 10) }))).toBe("6 of 10 episodes ready");
    expect(text(show({ seasons: undefined }), facts({ series: series(6, 10) }))).toBe("6 of 19 episodes ready");
  });

  it("takes a season pack as one download of the series", () => {
    const pack = item({ serviceId: "sonarr", tmdbId: 20, queueIds: [1, 2, 3, 4, 5, 6, 7, 8], subtitle: "Season 1, 8 episodes" });
    expect(standingOf(show(), facts({ downloads: downloads([pack]) }), NOW)).toMatchObject({ state: "downloading", etaSec: 840 });
  });

  it("ignores another season's download of the same show", () => {
    const other = item({ serviceId: "sonarr", tmdbId: 20, seasons: [2] });
    expect(text(show(), facts({ downloads: downloads([other]) }))).toBe("Looking for it");
    for (const seasons of [[1, 2], [], undefined]) {
      forgetRequestStates();
      expect(standingOf(show(), facts({ downloads: downloads([item({ ...other, seasons })]) }), NOW).state).toBe("downloading");
    }
  });

  it("is ready to watch when everything is there", () => {
    expect(text(req({ status: "available" }))).toBe("Ready to watch");
    expect(text(req(), facts({ movies: movie({ hasFile: true }) }))).toBe("Ready to watch");
    expect(text(show(), facts({ series: series(10, 10) }))).toBe("Ready to watch");
  });

  it("says not this time when declined", () => expect(text(req({ status: "declined" }))).toBe("Not this time"));
});

describe("when a service can't be reached", () => {
  const broken = facts({ downloads: downloads([], false) });

  it("keeps the last certain state, without its time left", () => {
    standingOf(req(), facts({ downloads: downloads([item()]) }), NOW);
    expect(standingOf(req(), broken, NOW)).toEqual({ state: "downloading" });
    expect(standingOf(req(), facts({ movies: null, downloads: null }), NOW)).toEqual({ state: "downloading" });
  });

  it("only says Approved when nothing certain was ever seen, never Looking for it", () => {
    expect(text(req(), broken)).toBe("Approved");
    expect(text(req(), facts({ movies: null }))).toBe("Approved");
    expect(text(show(), facts({ series: null }))).toBe("Approved");
    expect(text(show({ partial: true }), facts({ series: null }))).toBe("Some episodes ready");
  });

  it("treats a download held back as unknown", () => {
    expect(text(req(), facts({ downloads: downloads([item({ state: "delayed" })]) }))).toBe("Approved");
  });

  it("still knows what the files and dates say", () => {
    expect(text(req(), facts({ movies: movie({ hasFile: true }), downloads: null }))).toBe("Ready to watch");
    expect(text(req(), facts({ movies: movie({ digitalRelease: days(10) }), downloads: null }))).toBe("Waiting for release, 25 October");
  });

  it("forgets the remembered state when the request's own status changes", () => {
    standingOf(req(), facts({ downloads: downloads([item()]) }), NOW);
    expect(text(req({ status: "approved" }), broken)).toBe("Approved");
  });
});

describe("myRequestList", () => {
  const none = new Map();

  it("lists ready first, then what is on its way, then declined, newest first", () => {
    const list = [
      req({ id: "os-1", status: "declined" }),
      req({ id: "os-2", status: "pending", modified: days(-3) }),
      req({ id: "os-3", status: "available" }),
      req({ id: "os-4", status: "pending", modified: days(-2) }),
    ];
    expect(myRequestList(list, facts(), none, NOW).map((r) => r.id)).toEqual(["os-3", "os-4", "os-2", "os-1"]);
  });

  it("drops ready and declined requests after 30 days, and no others", () => {
    const list = [
      req({ id: "os-1", status: "available", modified: days(-31) }),
      req({ id: "os-2", status: "available", modified: days(-29) }),
      req({ id: "os-3", status: "declined", modified: days(-31) }),
      req({ id: "os-4", status: "declined", modified: days(-29) }),
      req({ id: "os-5", status: "pending", modified: days(-300) }),
    ];
    expect(myRequestList(list, facts({ movies: new Map() }), none, NOW).map((r) => r.id).sort()).toEqual(["os-2", "os-4", "os-5"]);
  });

  it("does not keep a series on the list because of a movie with the same id", () => {
    const list = [show({ status: "available", tmdbId: 10, arrId: undefined, modified: days(-60) })];
    expect(myRequestList(list, facts({ movies: movie({ fileAdded: days(-1) }) }), none, NOW)).toEqual([]);
  });

  it("counts the 30 days from the arrival and from the decision when those are later", () => {
    const list = [
      req({ id: "os-1", status: "available", modified: days(-60), addedAt: days(-3) }),
      req({ id: "os-2", status: "available", modified: days(-60), tmdbId: 10 }),
      req({ id: "os-3", status: "declined", modified: days(-60), tmdbId: 99 }),
    ];
    const decisions = new Map([[3, { decision: "declined" as const, reason: "Too big", at: new Date(days(-2)) }]]);
    const out = myRequestList(list, facts({ movies: movie({ hasFile: true, fileAdded: days(-1) }) }), decisions, NOW);
    expect(out.map((r) => r.id).sort()).toEqual(["os-1", "os-2", "os-3"]);
    expect(out.find((r) => r.id === "os-3")?.reason).toBe("Too big");
  });

  it("gives a reason only for a declined request that was declined with one", () => {
    const decisions = new Map([[1, { decision: "approved" as const, reason: "x", at: new Date(days(-1)) }]]);
    expect(myRequestList([req({ status: "declined" })], facts(), decisions, NOW)[0].reason).toBeUndefined();
  });

  it("never passes on release names or client names", () => {
    const out = myRequestList([req()], facts({ downloads: downloads([item({ clientName: "NZBGet", indexer: "Indexer" })]) }), none, NOW);
    expect(JSON.stringify(out)).not.toMatch(/SECRET|NZBGet|Indexer|radarr/);
  });
});

describe("texts", () => {
  it("counts the time left", () => {
    expect([30, 60, 5400, 7200, 3 * 86_400].map(timeLeft)).toEqual(["less than a minute", "1 minute", "2 hours", "2 hours", "3 days"]);
  });

  it("names the movie's year or the seasons", () => {
    const k = (kind: "movie" | "series", seasons?: number[], year = 2025) => requestKindText({ kind, seasons, year });
    expect([k("movie"), k("movie", undefined, 0), k("series"), k("series", [1]), k("series", [1, 2]), k("series", [1, 2, 3])]).toEqual([
      "Movie, 2025", "Movie", "Series", "Season 1", "Seasons 1 and 2", "3 seasons",
    ]);
  });

  it("groups the states", () => {
    expect([requestGroup("ready"), requestGroup("partial"), requestGroup("declined")]).toEqual(["ready", "way", "off"]);
  });
});

it("passes on when it was asked for, as a date and as a time", () => {
  const request = { id: "os-1", title: "x", kind: "movie" as const, year: 2025, status: "pending" as const, user: "1", requested: "15 Oct", createdAt: "2026-10-15T07:00:00.000Z" };
  const [row] = myRequestList([request], { movies: null, series: null, downloads: null }, new Map(), Date.parse("2026-10-15T10:00:00Z"));
  expect(row).toMatchObject({ state: "waiting", asked: "15 Oct", askedAt: "2026-10-15T07:00:00.000Z" });
});

describe("Earlier", () => {
  it("takes a removed title out of the current list", () => {
    const gone = { id: "os-1", title: "T", kind: "movie", year: 2025, user: "1", status: "approved", requested: "", modified: new Date().toISOString(), tmdbId: 1, gone: true } as const;
    const facts = { movies: new Map(), series: null, downloads: null };
    expect(myRequestList([gone], facts, new Map())).toEqual([]);
    expect(myRequestList([gone], { ...facts, movies: new Map([[1, { hasFile: true }]]) }, new Map())).toHaveLength(1);
    const show = { ...gone, kind: "series" } as const;
    const series = [{ id: 1, tmdbId: 1, seasons: [{ season: 1, have: 2, total: 2 }] }];
    expect(myRequestList([show], { ...facts, series }, new Map())).toHaveLength(1);
    expect(myRequestList([show], { ...facts, series: [] }, new Map())).toEqual([]);
    // Radarr or Sonarr unread: nobody looked for the file.
    expect(myRequestList([show], facts, new Map())).toHaveLength(1);
    expect(myRequestList([gone], { ...facts, movies: null }, new Map())).toHaveLength(1);
  });
});

describe("the current list and Earlier", () => {
  it("agree on a request approved in Aerie and declined in Overseerr later", () => {
    const old = { decision: "approved" as const, at: new Date(NOW - 60 * 86_400_000) };
    for (const [modified, earlier] of [[days(-2), false], [days(-40), true]] as const) {
      const r = req({ status: "declined", modified });
      expect(isEarlier(r, "declined", facts(), old, NOW)).toBe(earlier);
      expect(myRequestList([r], facts(), new Map([[1, old]]), NOW)).toHaveLength(earlier ? 0 : 1);
    }
  });
});
