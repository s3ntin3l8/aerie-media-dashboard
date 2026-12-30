/**
 * Replacements for "Free up space". Background jobs don't run in the demo, so one is running, one
 * finished and one needs a person, written straight into the scratch database.
 */
import { createClient } from "@libsql/client";
import { ADMIN, titleById } from "./catalog.mjs";

const GiB = 1024 ** 3;

const facts = (resolution, gib, more = {}) => ({
  resolution,
  dolbyVision: resolution === "2160p",
  hdr10: resolution === "2160p",
  objectSound: resolution === "2160p" ? "lossless" : "none",
  sound: resolution === "2160p" ? "Dolby TrueHD Atmos" : "DTS-HD MA",
  audioLanguages: ["English"],
  sizeBytes: Math.round(gib * GiB),
  bitrate: 30_000_000,
  ...more,
});

const BIN_ROOT = "/data/recycle";

/** `bin`: the folder it went to in the recycle bin, for one that can be brought back. */
const oldFile = (tmdbId, gib, resolution, name, bin) => ({
  // One less than the file that is there now (./replace.mjs numbers it tmdbId * 10).
  fileId: tmdbId * 10 - 1,
  episodeIds: [],
  name,
  sizeBytes: Math.round(gib * GiB),
  facts: facts(resolution, gib),
  ...(bin ? { binRoot: BIN_ROOT, binPath: `${BIN_ROOT}/${bin}/${name}` } : {}),
});

const ROWS = [
  {
    tmdbId: 9111,
    old: [8.4, "1080p", "Winter.Signal.2019.720p.HDTV-DEMO.mkv"],
    release: ["Winter.Signal.2019.1080p.BluRay.x264-DEMO", 6.1, 900],
    state: "attention",
    reason: "The download finished, but it wasn’t imported.",
    downloadId: "demo-replace-9111",
    ageHours: 30,
  },
  {
    tmdbId: 9102,
    old: [84.9, "2160p", "Salt.Meridian.2023.2160p.Remux-DEMO.mkv", "Salt Meridian (2023)"],
    release: ["Salt.Meridian.2023.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos-LOWTIDE", 24.6, 7150],
    state: "done",
    newFiles: [{ fileId: 91020, facts: facts("2160p", 24.6, { objectSound: "lossy", sound: "Dolby Digital+ Atmos" }) }],
    ageHours: 50,
  },
  {
    tmdbId: 9105,
    old: [42, "1080p", "Second.Harvest.2025.1080p.Remux-DEMO.mkv"],
    release: ["Second.Harvest.2025.1080p.BluRay.x264-DEMO", 9.6, 620],
    state: "downloading",
    downloadId: "demo-9105",
    ageHours: 1,
  },
];

/** The database must already be migrated and the admin exist. `now` is the demo's clock. */
export async function createDemoReplacements({ databaseUrl, now = Date.now() }) {
  const client = createClient({ url: databaseUrl });
  try {
    // The visual check also runs this demo against the base branch's code, which may lack the table.
    const { rows } = await client.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'replacements'");
    if (rows.length === 0) return;
    for (const r of ROWS) {
      const at = Math.floor(now / 1000) - r.ageHours * 3600;
      const [releaseTitle, gib, score] = r.release;
      await client.execute({
        sql: `INSERT INTO replacements (source, kind, external_id, title, service_id, record_id, old_files, release_title, release_size, release_score,
                new_files, download_id, state, reason, recycle_bin, monitored_before, keep, by_user_id, created_at, updated_at, finished_at)
              SELECT 'release', 'movie', ?, ?, 'radarr', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, id, ?, ?, ? FROM users WHERE lower(email) = lower(?)`,
        args: [
          r.tmdbId,
          titleById(r.tmdbId).title,
          r.tmdbId,
          JSON.stringify([oldFile(r.tmdbId, ...r.old)]),
          releaseTitle,
          Math.round(gib * GiB),
          score,
          r.newFiles ? JSON.stringify(r.newFiles) : null,
          r.downloadId ?? null,
          r.state,
          r.reason ?? null,
          JSON.stringify({ title: true, episodeIds: [] }),
          at,
          at,
          r.state === "downloading" ? null : at + 1800,
          ADMIN.email,
        ],
      });
    }
  } finally {
    client.close();
  }
}
