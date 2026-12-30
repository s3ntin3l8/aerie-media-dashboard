// ============================================================
// AERIE — monitoring around a replacement (server-only)
// Off while a chosen file is kept, and put back exactly as it was
// when nothing came of it.
// ============================================================
import "server-only";
import { arrSend } from "@/lib/integrations/clients/arr";
import { sendMonitored, type TitleRecord } from "@/lib/media/monitoring";
import type { MonitoredBefore } from "@/lib/media/replacementTypes";
import type { FileNow, TitleNow } from "@/lib/media/replacements/current";
import { targetOf, type Row } from "@/lib/media/replacements/store";

export function monitoredOf(now: TitleNow, files: FileNow[], wholeSeason: boolean): MonitoredBefore {
  if (now.episodes.length === 0) return { title: now.monitored, episodeIds: [] };
  const about = new Set(wholeSeason ? now.episodes.map((e) => e.id) : files.flatMap((f) => f.episodeIds));
  const episodes = now.episodes.filter((e) => about.has(e.id));
  return { title: now.monitored, episodeIds: episodes.filter((e) => e.monitored).map((e) => e.id), allEpisodeIds: episodes.map((e) => e.id) };
}

async function setEpisodes(episodeIds: number[], monitored: boolean): Promise<void> {
  if (episodeIds.length > 0) await arrSend("sonarr", "PUT", "/api/v3/episode/monitor", { episodeIds, monitored });
}

type About = Pick<Row, "kind" | "externalId" | "season" | "episodes">;

/** The movie, or the whole season, itself; a season takes its episodes with it. */
async function setWhole(row: About, record: TitleRecord, monitored: boolean): Promise<void> {
  await sendMonitored(targetOf(row), record, monitored);
}

/** Turn off what `before` says was on. */
export async function turnOff(row: About, record: TitleRecord, before: MonitoredBefore): Promise<void> {
  if (row.kind === "movie" || !row.episodes) await setWhole(row, record, false);
  if (row.kind === "series") await setEpisodes(row.episodes ? (before.allEpisodeIds ?? before.episodeIds) : before.episodeIds, false);
}

/** Put back what was monitored. */
export async function putBack(row: About, record: TitleRecord, before: MonitoredBefore): Promise<void> {
  if (row.kind === "movie") return setWhole(row, record, before.title);
  if (!row.episodes) await setWhole(row, record, before.title);
  const on = new Set(before.episodeIds);
  await setEpisodes(before.episodeIds, true);
  await setEpisodes((before.allEpisodeIds ?? []).filter((id) => !on.has(id)), false);
}

/** "Allow upgrades again": as before, and on when nothing was. */
export async function allowAgain(row: About, record: TitleRecord, before: MonitoredBefore): Promise<void> {
  const wasOn = row.kind === "movie" ? before.title : before.episodeIds.length > 0;
  if (wasOn) return putBack(row, record, before);
  if (row.kind === "movie" || !row.episodes) return setWhole(row, record, true);
  await setEpisodes(before.allEpisodeIds ?? [], true);
}
