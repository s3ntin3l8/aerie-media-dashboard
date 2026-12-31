/**
 * The demo's manual release search and grab in Radarr and Sonarr. The results carry the address
 * fields the real services send, so that the app has something it must not pass on.
 */
import { titleById } from "./catalog.mjs";
import { OPTIMIZE_RELEASES } from "./optimize.mjs";

const GiB = 1024 ** 3;

// quality, GiB, indexer, protocol, age in hours, seeders, custom formats, score, rejections
const ROWS = [
  ["Bluray-2160p", 58.4, "Northgate", "torrent", 50, 212, ["HDR10", "TrueHD Atmos"], 7300, []],
  ["WEBDL-2160p", 21.7, "Harbour", "usenet", 2, undefined, ["Dolby Vision"], 8350, []],
  ["Bluray-1080p", 12.9, "Northgate", "torrent", 310, 188, ["x264"], 620, []],
  ["WEBDL-1080p", 6.2, "Harbour", "usenet", 20, undefined, [], 0, []],
  ["WEBDL-720p", 2.8, "Tidepool", "torrent", 900, 24, [], 0, ["Quality is not wanted in profile"]],
  ["CAM", 1.4, "Tidepool", "torrent", 2100, 3, ["LQ"], -10000, ["Custom format score -10000 is below the minimum of 0", "Not enough seeders"]],
];

/** The end of each release's name, after what was searched for. */
const SUFFIX = {
  "Bluray-2160p": "2160p.BluRay.DV.HDR.TrueHD.Atmos-ARDEN",
  "WEBDL-2160p": "2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-KESTREL",
  "Bluray-1080p": "1080p.BluRay.DTS-HD.MA.5.1.x264-MARLOW",
  "WEBDL-1080p": "1080p.WEB-DL.DDP5.1.H264-LOWTIDE",
  "WEBDL-720p": "720p.WEB-DL.AAC2.0.H264-HOLLIS",
  CAM: "CAM.x264-NOISE",
};

const pad = (n) => String(n).padStart(2, "0");

function releases(name, rows = ROWS) {
  return rows.map(([quality, gib, indexer, protocol, ageHours, seeders, formats, score, rejections, suffix = SUFFIX[quality], languages = ["English"]], i) => {
    const hash = `${i}`.repeat(40);
    const page = `https://indexer.invalid/${i}?apikey=demo-indexer-key`;
    return {
      guid: `${page}&guid=${encodeURIComponent(name)}-${i}`,
      indexerId: i + 1,
      indexer,
      title: `${name}.${suffix}`,
      protocol,
      ageMinutes: ageHours * 60,
      size: Math.round(gib * GiB),
      seeders,
      quality: { quality: { name: quality } },
      customFormats: formats.map((f) => ({ name: f })),
      customFormatScore: score,
      languages: languages.map((name) => ({ name })),
      rejected: rejections.length > 0,
      rejections,
      infoHash: protocol === "torrent" ? hash : undefined,
      magnetUrl: protocol === "torrent" ? `magnet:?xt=urn:btih:${hash}` : undefined,
      downloadUrl: `${page}&download=1`,
      infoUrl: page,
      commentUrl: `${page}#comments`,
    };
  });
}

/** What was searched for, as it would appear in a release's name. */
function nameOf(q) {
  const episodeId = Number(q.get("episodeId"));
  const title = titleById(q.get("movieId") ?? q.get("seriesId") ?? Math.floor(episodeId / 10_000));
  if (!title) return null;
  const dotted = title.title.replace(/[^A-Za-z0-9]+/g, ".");
  if (episodeId) return `${dotted}.S${pad(Math.floor(episodeId / 100) % 100)}E${pad(episodeId % 100)}`;
  return q.has("seasonNumber") ? `${dotted}.S${pad(Number(q.get("seasonNumber")))}` : `${dotted}.${title.year}`;
}

/** `onGrab(svc, title, searched)` hears of every release grabbed. */
export function createReleases(onGrab = () => {}) {
  const offered = new Map(); // "svc:guid" -> what it is and what was searched for

  return {
    /** `{ body, status }` for a release call; undefined for any other request. */
    async handle(req, svc, path, q) {
      if (path !== "api/v3/release") return undefined;
      if (req.method === "POST") {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const { guid } = JSON.parse(raw || "{}");
        const found = offered.get(`${svc}:${guid}`);
        if (found) {
          onGrab(svc, found.title, found.searched);
          return { status: 200, body: { guid } };
        }
        return { status: 404, body: { message: "Couldn't find requested release in cache, try searching again" } };
      }
      const name = nameOf(q);
      const list = name ? releases(name, OPTIMIZE_RELEASES[q.get("movieId")]) : [];
      for (const r of list) offered.set(`${svc}:${r.guid}`, { title: r.title, searched: q });
      return { status: 200, body: list };
    },
  };
}
