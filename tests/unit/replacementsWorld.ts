// A Radarr and a Sonarr that remember what was done to them, behind a stubbed fetch.
import { vi } from "vitest";

export const GiB = 1024 ** 3;
export const NOT_BETTER = "Not a Custom Format upgrade for existing movie file(s). New: [] (50). Existing: [] (100)";
export const RELEASE = "Film.2020.2160p.UHD.BluRay.DV.HDR10.TrueHD.Atmos.7.1-GRP";
export const PACK = "Harbour.S02.2160p.UHD.BluRay.DV.HDR10.TrueHD.Atmos.7.1-GRP";

export const media = (more: Record<string, string> = {}) => ({
  resolution: "3840x2160",
  videoDynamicRange: "HDR",
  videoDynamicRangeType: "DV HDR10",
  audioCodec: "TrueHD Atmos",
  audioLanguages: "eng",
  runTime: "2:00:00",
  ...more,
});
export const file = (id: number, more: Record<string, unknown> = {}) => ({
  id,
  size: 60 * GiB,
  relativePath: `Season/Old.${id}.mkv`,
  customFormatScore: 100,
  mediaInfo: media(),
  ...more,
});

const release = (title: string, more: Record<string, unknown>) => ({
  guid: `guid-${title}`,
  indexerId: 3,
  indexer: "Lantern",
  title,
  protocol: "torrent",
  ageMinutes: 90,
  size: 30 * GiB,
  seeders: 20,
  quality: { quality: { name: "Bluray-2160p" } },
  customFormats: [],
  customFormatScore: 50,
  languages: [{ name: "English" }],
  rejected: true,
  rejections: [NOT_BETTER],
  ...more,
});

type Reply = Response | Promise<Response> | undefined;

export function makeWorld() {
  const world = {
    movie: { id: 7, tmdbId: 100, title: "Film", path: "/srv/films/Film (2020)", monitored: true, movieFile: file(1) as ReturnType<typeof file> | undefined, images: [{ coverType: "poster", url: "/MediaCover/7/poster.jpg" }] },
    season: true,
    episodes: [
      { id: 51, seasonNumber: 2, episodeNumber: 1, episodeFileId: 11 as number | undefined, monitored: true },
      { id: 52, seasonNumber: 2, episodeNumber: 2, episodeFileId: 12 as number | undefined, monitored: false },
      { id: 53, seasonNumber: 2, episodeNumber: 3, episodeFileId: undefined as number | undefined, monitored: true },
    ],
    episodeFiles: [file(11, { seasonNumber: 2 }), file(12, { seasonNumber: 2 })],
    releases: [] as object[],
    queue: { radarr: [] as Record<string, unknown>[], sonarr: [] as Record<string, unknown>[] },
    history: [] as Record<string, unknown>[],
    bin: "/srv/.recycle" as string | null,
    command: "started",
    importFiles: [] as Record<string, unknown>[],
    /** What lies in the recycle bin, with full paths. */
    binFiles: [] as Record<string, unknown>[],
    sent: [] as { host: string; method: string; path: string; body: Record<string, unknown> }[],
    /** Answers instead of the usual one. */
    override: (() => undefined) as (path: string, method: string, host: string) => Reply,
  };

  const grabbed = (host: string, title: string) => {
    const ids = host === "radarr" ? [undefined] : [51, 52];
    for (const episodeId of ids) {
      world.history.push({ id: world.history.length + 1, eventType: "grabbed", downloadId: "DL1", sourceTitle: title, date: new Date().toISOString(), episodeId });
    }
  };

  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const host = url.host.split(".")[0] as "radarr" | "sonarr";
    const path = url.pathname;
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(init.body as string) : {};
    if (method !== "GET") world.sent.push({ host, method, path, body });
    const own = world.override(path, method, host);
    if (own) return own;
    const json = (value: unknown) => Response.json(value as object);
    if (path === "/api/v3/movie" || path === "/api/v3/movie/7") return json(path.endsWith("7") ? world.movie : [world.movie]);
    if (path === "/api/v3/movie/editor") {
      world.movie.monitored = body.monitored;
      return json({});
    }
    const series = { id: 5, tvdbId: 900, title: "Harbour", path: "/srv/series/Harbour", images: [], seasons: [{ seasonNumber: 2, monitored: world.season }] };
    if (path === "/api/v3/series") return json([series]);
    if (path === "/api/v3/series/5") {
      if (method === "GET") return json(series);
      const next = body.seasons[0].monitored;
      // As Sonarr does: a changed season takes its episodes along.
      if (next !== world.season) world.episodes.forEach((e) => (e.monitored = next));
      world.season = next;
      return json({});
    }
    if (path === "/api/v3/episode/monitor") {
      for (const e of world.episodes) if (body.episodeIds.includes(e.id)) e.monitored = body.monitored;
      return json({});
    }
    if (path === "/api/v3/episode") return json(world.episodes);
    if (path === "/api/v3/episodefile") return json(world.episodeFiles);
    if (path === "/api/v3/release") {
      if (method === "GET") return json(world.releases);
      grabbed(host, (world.releases[0] as { title: string }).title);
      return json({});
    }
    if (path === "/api/v3/config/mediamanagement") return world.bin === null ? new Response(null, { status: 500 }) : json({ recycleBin: world.bin });
    if (path === "/api/v3/queue") return json({ totalRecords: world.queue[host].length, records: world.queue[host] });
    if (path.startsWith("/api/v3/history/")) return json(world.history);
    if (path === "/api/v3/manualimport") {
      const folder = url.searchParams.get("folder");
      return json(folder === null ? world.importFiles : world.binFiles.filter((f) => (f.path as string).startsWith(`${folder}/`)));
    }
    if (path === "/api/v3/command") return json({ id: 99 });
    if (path === "/api/v3/command/99") return json({ status: world.command });
    return new Response(null, { status: 404 });
  });

  return {
    world,
    fetchMock,
    movieRelease: (more: Record<string, unknown> = {}) => release(RELEASE, more),
    packRelease: (more: Record<string, unknown> = {}) => release(PACK, { fullSeason: true, ...more }),
    /** The finished movie download that Radarr refuses to import by itself. */
    refused(messages = [NOT_BETTER], state = "importPending") {
      world.queue.radarr = [
        { id: 1, downloadId: "DL1", movie: { tmdbId: 100 }, size: 10, sizeleft: 0, status: "completed", trackedDownloadState: state, trackedDownloadStatus: "warning", statusMessages: [{ messages }] },
      ];
      world.importFiles = [{ path: "/dl/new/Film.mkv", relativePath: "Film.mkv", movie: { id: 7, tmdbId: 100, title: "Film" }, rejections: messages.map((reason) => ({ reason })) }];
    },
    /** Radarr imported the download: the new file is in place. */
    importMovie(mediaInfo: Record<string, string> | undefined = media()) {
      world.movie.movieFile = file(2, { size: 30 * GiB, mediaInfo });
      world.history.push({ id: world.history.length + 1, eventType: "downloadFolderImported", downloadId: "DL1" });
      world.queue.radarr = [];
    },
    packFile: (episode: number, rejections: string[] = [NOT_BETTER], more: Record<string, unknown> = {}) => ({
      path: `/dl/pack/e${episode}.mkv`,
      relativePath: `e${episode}.mkv`,
      series: { id: 5, tvdbId: 900, title: "Harbour" },
      episodes: [{ id: 50 + episode, seasonNumber: 2, episodeNumber: episode }],
      rejections: rejections.map((reason) => ({ reason })),
      ...more,
    }),
    importEpisode(episode: number) {
      const id = 20 + episode;
      world.episodeFiles = [...world.episodeFiles.filter((f) => f.id !== 10 + episode), file(id, { seasonNumber: 2, size: 30 * GiB })];
      world.episodes.find((e) => e.id === 50 + episode)!.episodeFileId = id;
      world.history.push({ id: world.history.length + 1, eventType: "downloadFolderImported", downloadId: "DL1", episodeId: 50 + episode });
    },
  };
}
