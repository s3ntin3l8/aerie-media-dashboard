/**
 * The demo's import by hand: the files of the stuck Copper Hollow downloads (./upstream.mjs) and the ManualImport command that takes it out of the queue.
 * The command's progress is answered by ./monitoring.mjs like any other.
 */
import { titleById, tvdbIdOf } from "./catalog.mjs";

const GiB = 1024 ** 3;
const folderOf = (episode) => `Copper.Hollow.S01E0${episode}.1080p.WEB-DL.DDP5.1.H.264-DEMO`;

function files(downloadId) {
  // `demo-9209` is episode 5, which Sonarr couldn't tell; the others (`demo-9209-e1` …) it could.
  const found = /^demo-9209(?:-e([1-8]))?$/.exec(downloadId ?? "");
  if (!found) return [];
  const t = titleById(9209);
  const guess = found[1] && Number(found[1]);
  const FOLDER = folderOf(guess || 5);
  const file = (name, size, reason, episodes = []) => ({
    path: `/data/downloads/${FOLDER}/${name}`,
    relativePath: name,
    folderName: FOLDER,
    size: Math.round(size),
    series: { id: t.tmdbId, tvdbId: tvdbIdOf(t.tmdbId), title: t.title, year: t.year, seasons: [{ seasonNumber: 1 }] },
    episodes,
    releaseType: "unknown",
    quality: { quality: { id: 3, name: "WEBDL-1080p" }, revision: { version: 1 } },
    languages: [{ id: 1, name: "English" }],
    releaseGroup: "DEMO",
    indexerFlags: 0,
    downloadId,
    rejections: [{ type: "permanent", reason }],
  });
  if (guess) {
    const episode = { id: t.tmdbId * 100 + guess, seasonNumber: 1, episodeNumber: guess };
    return [file(`${FOLDER}.mkv`, 2.4 * GiB, "Matched to series by ID, manual import required", [episode])];
  }
  return [
    file(`${FOLDER}.mkv`, 2.4 * GiB, "Unable to identify the episode from the file name"),
    file("Sample/sample.mkv", 0.05 * GiB, "Sample"),
  ];
}

export function createImports() {
  const imported = new Set();
  return {
    /** The list of files; undefined for any other request. */
    read(svc, path, q) {
      return path === "api/v3/manualimport" ? files(q.get("downloadId")) : undefined;
    },
    /** A command was sent (./monitoring.mjs answers it). */
    command(svc, sent) {
      if (sent.name !== "ManualImport") return;
      for (const f of sent.files ?? []) imported.add(`${svc}:${f.downloadId}`);
    },
    /** The queue answer without what was imported. */
    apply(svc, path, data) {
      if (path !== "api/v3/queue" || !imported.size) return data;
      const records = data.records.filter((r) => !imported.has(`${svc}:${r.downloadId}`));
      return { ...data, records, totalRecords: records.length };
    },
  };
}
