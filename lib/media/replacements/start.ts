// ============================================================
// AERIE — start replacing a file with a chosen release (server-only)
// The caller checks `library` write. The order matters: everything
// is read again, the row is written, monitoring goes off, and only
// then the grab. The job takes it from there.
// ============================================================
import "server-only";
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { IntegrationError } from "@/lib/integrations/http";
import { logText } from "@/lib/logText";
import { checkReplacement, currentFacts } from "@/lib/media/fileFacts";
import { readHistory } from "@/lib/media/importHistory";
import { arrFor, bustMonitoring, findRecord, NotThere, targetName } from "@/lib/media/monitoring";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import { recycleBinPath } from "@/lib/media/recycleBin";
import { RECYCLE_BIN_TEXT } from "@/lib/media/recycleBinText";
import { GrabFailed, releaseToReplace, searchKept, type Covers } from "@/lib/media/releases";
import type { ReplacementResult } from "@/lib/media/replacementTypes";
import { filesFor, readNow, type FileNow, type TitleNow } from "@/lib/media/replacements/current";
import { restoreFailed, settleFailed } from "@/lib/media/replacements/failed";
import { monitoredOf, turnOff } from "@/lib/media/replacements/monitor";
import { addRow, MAX_RUNNING, runningRows, sameTitle, unrestoredRows, withRow, withStartLock } from "@/lib/media/replacements/store";
import type { AppUser } from "@/lib/types";

const INVALID: ReplacementResult = { ok: false, message: "That release can't replace a file." };
const AGAIN: ReplacementResult = { ok: false, searchAgain: true, message: "Search again." };

const no = (message: string): ReplacementResult => ({ ok: false, message });

/** Why the release doesn't hold the episodes it would have to, as far as that is known. */
function missingEpisodes(target: MonitorTarget, covers: Covers, now: TitleNow, files: FileNow[]): string | null {
  if (target.kind === "movie") return null;
  if (target.episodes && covers.fullSeason) return "This release is a whole season, not one episode.";
  if (covers.fullSeason || (covers.fullSeason === undefined && covers.episodes.length === 0)) return null;
  const held = new Set(files.flatMap((f) => f.episodeIds));
  const needed = now.episodes.filter((e) => held.has(e.id)).map((e) => e.number);
  // An episode search can answer with a release that names no number.
  const has = new Set(covers.episodes.length > 0 ? covers.episodes : (target.episodes ?? []));
  if (!needed.every((n) => has.has(n))) return "This release doesn't hold every episode that would be replaced.";
  // For one episode, more than its file holds now would be refused at the import.
  return target.episodes && [...has].some((n) => !needed.includes(n)) ? "This release holds more episodes than would be replaced." : null;
}

export async function beginReplacement(user: AppUser, input: unknown): Promise<ReplacementResult> {
  const { searchId, index, confirmNoBin } = (input ?? {}) as Record<string, unknown>;
  if (typeof searchId !== "string" || typeof index !== "number" || !Number.isInteger(index)) return INVALID;
  const held = releaseToReplace(user, searchId, index);
  if (!held) return searchKept(user, searchId) ? INVALID : AGAIN;
  const { target, release } = held;
  if (target.kind === "series" && target.season === undefined) return INVALID;
  const service = arrFor(target);

  try {
    const record = await findRecord(target);
    const kind = target.kind;
    const externalId = target.kind === "movie" ? target.tmdbId : target.tvdbId;
    const season = target.kind === "movie" ? null : target.season!;
    const about = { kind, externalId, season, episodes: null };

    // Monitoring an earlier try left off goes back first, or it would be taken for how things were.
    for (const earlier of (await unrestoredRows()).filter((r) => sameTitle(r, about))) {
      if (!(await restoreFailed(earlier))) return no("Monitoring from an earlier try couldn't be put back yet. Try again in a minute.");
    }

    const now = await readNow(target, record.id);
    const files = filesFor(now, target);
    if (files.length === 0) return no("There is no file here to replace.");
    const episodes = target.kind === "series" && target.episodes ? now.episodes.filter((e) => files.some((f) => f.episodeIds.includes(e.id))).map((e) => e.number) : null;
    const missing = missingEpisodes(target, held.covers, now, files);
    if (missing) return no(missing);
    const facts = files.map((f) => currentFacts([f.media]));
    const check = checkReplacement(currentFacts(files.map((f) => f.media)), release);
    if (!check.allowed) return no(`${check.reasons.join(". ")}.`);

    const binPath = await recycleBinPath(service);
    const recycleBin = binPath === null ? null : binPath !== "";
    if (recycleBin !== true && confirmNoBin !== true) {
      const confirm = recycleBin === null ? "unknown" : "none";
      return { ok: false, confirm, message: RECYCLE_BIN_TEXT[confirm] };
    }

    const added = await withStartLock(async () => {
      const running = await runningRows();
      if (running.some((r) => sameTitle(r, about))) return "This is already being replaced.";
      if (running.length >= MAX_RUNNING) return `${MAX_RUNNING} replacements are running. Wait until one has finished.`;
      const history = await readHistory(service, record.id);
      const at = new Date();
      return addRow({
        kind,
        externalId,
        title: record.title,
        season,
        episodes,
        serviceId: service,
        recordId: record.id,
        oldFiles: files.map((f, i) => ({
          fileId: f.fileId,
          episodeIds: f.episodeIds,
          name: f.name,
          sizeBytes: f.sizeBytes,
          facts: facts[i],
          ...(f.score === undefined ? {} : { score: f.score }),
        })),
        releaseTitle: release.title,
        releaseSize: release.size,
        releaseScore: release.customFormatScore,
        historyAfter: history.reduce((max, h) => Math.max(max, h.id), 0),
        state: "downloading",
        recycleBin,
        monitoredBefore: monitoredOf(now, files, !episodes),
        byUserId: user.id,
        createdAt: at,
        updatedAt: at,
      });
    });
    if (typeof added === "string") return no(added);
    const row = added;

    // While this holds the row, the job leaves it alone.
    return (await withRow(row.id, async (): Promise<ReplacementResult> => {
      let grabbing = false;
      try {
        await runOperation(
          { action: "Replace file", serviceId: service, target: `${targetName(target, record)}: ${release.title}`, section: "library" },
          async () => {
            await turnOff(row, record, row.monitoredBefore);
            grabbing = true;
            await held.send();
          },
        );
        return { ok: true, message: "The download started. Aerie follows it from here." };
      } catch (e) {
        const status = e instanceof GrabFailed ? e.status : undefined;
        console.warn(`[replacements] start: ${logText(safeErrorText(e))}`);
        // Refused, or nothing was asked yet: certain. Anything else may have gone through.
        if (grabbing && !(status !== undefined && status >= 400 && status < 500)) {
          return no("No clear answer came back. Aerie keeps watching: it is listed as running until it knows.");
        }
        await settleFailed(row, grabbing ? "The release couldn't be grabbed." : "Monitoring couldn't be turned off, so nothing was grabbed.");
        if (status === 404) {
          held.forget();
          return AGAIN;
        }
        const why = user.role === "admin" ? safeErrorText(e) : "Please try again.";
        return no(`${grabbing ? "The release couldn't be grabbed." : "Nothing was grabbed."} ${why}`);
      } finally {
        bustMonitoring(target, record.id);
      }
    }))!;
  } catch (e) {
    if (e instanceof NotThere) return no(e.message);
    const why = safeErrorText(e instanceof IntegrationError && e.detail ? e.detail : e);
    console.warn(`[replacements] start: ${logText(why)}`);
    return no(user.role === "admin" ? `The replacement couldn't be started. ${why}` : "The replacement couldn't be started. Please try again.");
  }
}
