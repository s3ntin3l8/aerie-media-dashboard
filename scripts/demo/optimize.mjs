/**
 * The demo's large files, for "Free up space": two movies with much larger files than the rest,
 * the releases a search finds for them, and a smaller one already in place of a third.
 * Laid over ./library.mjs; releases for the two are asked for by ./releases.mjs.
 */
const GiB = 1024 ** 3;

/** By TMDB id: what the movie's file is. */
const FILES = {
  9106: { gib: 71, quality: "Bluray-2160p", score: 7300, sound: "TrueHD Atmos", languages: "eng/ger", runTime: "1:49:00" },
  9108: { gib: 62.3, quality: "Bluray-2160p", score: 7300, sound: "TrueHD Atmos", runTime: "1:39:00" },
  9102: { gib: 24.6, quality: "WEBDL-2160p", score: 7150, sound: "EAC3 Atmos", runTime: "2:06:00" },
};

// quality, GiB, indexer, protocol, age in hours, seeders, custom formats, score, rejections, end of the name, languages
const rows = (sizes, second) => [
  ["WEBDL-2160p", sizes[0], "Harbour", "usenet", 30, undefined, ["Dolby Vision"], 8350, [], "2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-KESTREL"],
  ["WEBDL-2160p", sizes[1], "Northgate", "torrent", 200, 64, ["Dolby Vision"], 7150, [], "2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-LOWTIDE", second],
  ["WEBDL-2160p", sizes[2], "Tidepool", "torrent", 410, 31, ["Dolby Vision"], 4850, [], "2160p.WEB-DL.DV.HDR.DDP5.1-NORTH"],
];

/** What a search finds for these movies, by TMDB id. */
// The Cartographer's highest score lacks German, so the next one is preselected.
export const OPTIMIZE_RELEASES = { 9106: rows([31.4, 23.8, 19.6], ["English", "German"]), 9108: rows([24.6, 18.9, 16.2]) };

function withFile(movie) {
  const own = FILES[movie.tmdbId];
  if (!own || !movie.movieFile) return movie;
  const size = Math.round(own.gib * GiB);
  return {
    ...movie,
    sizeOnDisk: movie.sizeOnDisk ? size : 0,
    movieFile: {
      ...movie.movieFile,
      size,
      customFormatScore: own.score,
      quality: { quality: { ...movie.movieFile.quality.quality, name: own.quality, resolution: 2160 } },
      mediaInfo: {
        ...movie.movieFile.mediaInfo,
        resolution: "3840x2160",
        videoDynamicRange: "HDR",
        videoDynamicRangeType: "DV HDR10",
        audioCodec: own.sound,
        audioLanguages: own.languages ?? "eng",
        audioStreamCount: (own.languages ?? "eng").split("/").length,
        runTime: own.runTime,
      },
    },
  };
}

/** Radarr's movies, whole list or by TMDB id, with these files. */
export function withOptimizeFiles(svc, path, data) {
  if (svc !== "radarr" || path !== "api/v3/movie" || !Array.isArray(data)) return data;
  return data.map(withFile);
}
