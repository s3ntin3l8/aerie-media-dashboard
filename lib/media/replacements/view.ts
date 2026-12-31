// ============================================================
// AERIE — replacements as the browser gets them (server-only)
// Field by field: no path, download id or command id. Callers check
// `library` write.
// ============================================================
import "server-only";
import { neutralArtwork } from "@/lib/data/redact";
import { arrGet, arrPoster } from "@/lib/integrations/clients/arr";
import { cached } from "@/lib/integrations/clients/cache";
import { mergeFacts } from "@/lib/media/fileFacts";
import type { FileFacts } from "@/lib/media/fileFactTypes";
import { plainRelease, spokenText } from "@/lib/media/releaseText";
import type { ReplacementList, ReplacementView } from "@/lib/media/replacementTypes";
import { mayAllowUpgrades, mayRestore, mayRetry, superseded } from "@/lib/media/replacements/person";
import { allRows, isRunning, rowsOfTitle, type Row } from "@/lib/media/replacements/store";
import type { AppUser } from "@/lib/types";

/** Finished ones stay listed this long. */
export const KEEP_DAYS = 30;
const POSTER_TTL_MS = 10 * 60_000;

/** "4K, Dolby Vision, Dolby TrueHD Atmos, English and German"; what wasn't read is left out. */
export function factsText(f: FileFacts): string {
  const picture = f.dolbyVision === true ? "Dolby Vision" : f.hdr10 === true ? "HDR10" : f.hdr10 === false ? "SDR" : undefined;
  return [
    f.resolution === "unknown" ? undefined : f.resolution === "2160p" ? "4K" : f.resolution,
    picture,
    // Already in plain words (lib/media/fileFacts.ts): naming it again would lose "Digital+".
    f.sound === "unknown" ? undefined : f.sound,
    f.audioLanguages === "unknown" ? undefined : spokenText(f.audioLanguages),
  ]
    .filter(Boolean)
    .join(", ");
}

/** The cover, or none: a list without covers is better than no list. */
async function posterOf(row: Row): Promise<string | undefined> {
  try {
    const art = await cached(`replacements:poster:${row.serviceId}:${row.recordId}`, POSTER_TTL_MS, async () => {
      const path = row.serviceId === "radarr" ? "movie" : "series";
      const record = await arrGet<{ images?: { coverType: string; remoteUrl?: string; url?: string }[] }>(row.serviceId, `/api/v3/${path}/${row.recordId}`, 5_000);
      return arrPoster(row.serviceId, { images: (record.images ?? []).filter((i) => i.coverType === "poster") }) ?? null;
    });
    return art?.startsWith("/api/artwork?") ? `${art}&size=small` : undefined;
  } catch {
    return undefined;
  }
}

/** What a replacement is bringing in, before it is there: for a way back, the files it left. */
function comingText(row: Row, rows: Row[]): string {
  const from = row.source === "restore" ? rows.find((r) => r.id === row.restoreOf) : undefined;
  if (from) return factsText(mergeFacts(from.oldFiles.map((f) => f.facts)));
  return plainRelease({ title: row.releaseTitle, quality: "", customFormats: [], languages: [] });
}

function oldFileOf(row: Row): ReplacementView["oldFile"] {
  if (row.oldFiles.some((f) => f.binGone)) return "gone";
  return row.recycleBin === null ? "unknown" : row.recycleBin ? "bin" : "gone";
}

async function viewOf(row: Row, rows: Row[]): Promise<ReplacementView> {
  const newFacts = row.newFiles?.map((f) => f.facts);
  // "Keep this version" is about a new file: without one, only the way back to upgrades is offered.
  const kept = row.keep && (row.state === "done" || (row.state === "attention" && Boolean(row.newFiles))) && !superseded(row, rows);
  return {
    id: row.id,
    source: row.source,
    kind: row.kind,
    externalId: row.externalId,
    title: row.title,
    season: row.season,
    episodes: row.episodes,
    poster: await posterOf(row),
    state: row.state,
    reason: row.reason,
    keep: kept,
    oldText: factsText(mergeFacts(row.oldFiles.map((f) => f.facts))),
    newText: newFacts?.length ? factsText(mergeFacts(newFacts)) : comingText(row, rows),
    oldNames: row.oldFiles.map((f) => f.name),
    oldSizeBytes: row.oldFiles.reduce((sum, f) => sum + f.sizeBytes, 0),
    newSizeBytes: newFacts?.length ? newFacts.reduce((sum, f) => sum + f.sizeBytes, 0) : row.releaseSize,
    score: row.releaseScore,
    oldFile: newFacts ? oldFileOf(row) : null,
    may: { retryImport: mayRetry(row, rows), allowUpgrades: mayAllowUpgrades(row, rows), restore: mayRestore(row, rows) },
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

const recent = (row: Row) => isRunning(row) || (row.finishedAt?.getTime() ?? 0) > Date.now() - KEEP_DAYS * 86_400_000;

/**
 * Running ones and those finished within 30 days. For one title, also what is still kept there,
 * however old, and nothing that a newer one took over.
 */
export async function listReplacements(user: Pick<AppUser, "role">, title?: { kind: Row["kind"]; externalId: number }): Promise<ReplacementList> {
  const rows = title ? await rowsOfTitle(title.kind, title.externalId) : await allRows();
  const shown = rows.filter((row) =>
    title ? !superseded(row, rows) && (recent(row) || (row.keep && (row.state === "done" || row.state === "attention"))) : recent(row),
  );
  const items = await Promise.all(shown.map((row) => viewOf(row, rows)));
  // Covers are addressed by their service's id, which not everyone may see.
  return { items: user.role === "admin" ? items : neutralArtwork(items) };
}
