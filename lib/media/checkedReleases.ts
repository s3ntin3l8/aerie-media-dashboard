// ============================================================
// AERIE — what each release of a search would do to the current
// files (server-only). Read now, like the start does, which checks
// again. Callers check `library` write first.
// ============================================================
import "server-only";
import { safeErrorText } from "@/lib/admin/operations";
import { neutralArtwork } from "@/lib/data/redact";
import { arrGet, arrPoster } from "@/lib/integrations/clients/arr";
import { logText } from "@/lib/logText";
import type { CheckedRelease, CheckedSearch, ReplaceAbout } from "@/lib/media/checkedReleaseTypes";
import { checkReplacement, currentFacts, releaseFacts, type CurrentFiles } from "@/lib/media/fileFacts";
import { arrFor, findRecord, NotThere } from "@/lib/media/monitoring";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import { recycleBinSetting } from "@/lib/media/recycleBin";
import { releaseToReplace, searchTarget, type Covers } from "@/lib/media/releases";
import { plainRelease } from "@/lib/media/releaseText";
import type { Release, ReleaseSearch } from "@/lib/media/releaseTypes";
import { filesFor, readNow, type FileNow, type TitleNow } from "@/lib/media/replacements/current";
import type { AppUser } from "@/lib/types";

const TIMEOUT_MS = 5_000;

interface Read {
  about: ReplaceAbout;
  current: CurrentFiles;
  now: TitleNow;
  files: FileNow[];
}

/** Title, year and cover; without them the check still works. */
async function named(target: MonitorTarget, recordId: number) {
  const service = arrFor(target);
  try {
    const path = target.kind === "movie" ? "movie" : "series";
    const record = await arrGet<{ year?: number; images?: { coverType: string; remoteUrl?: string; url?: string }[] }>(
      service,
      `/api/v3/${path}/${recordId}`,
      TIMEOUT_MS,
    );
    const art = arrPoster(service, { images: (record.images ?? []).filter((i) => i.coverType === "poster") });
    return { year: record.year || undefined, poster: art?.startsWith("/api/artwork?") ? `${art}&size=small` : undefined };
  } catch {
    return {};
  }
}

async function readCurrent(user: AppUser, target: MonitorTarget): Promise<Read> {
  const service = arrFor(target);
  const record = await findRecord(target);
  const [now, bin, names] = await Promise.all([readNow(target, record.id), recycleBinSetting(service), named(target, record.id)]);
  const files = filesFor(now, target);
  if (files.length === 0) throw new NotThere("There is no file here to replace.");
  const current = currentFacts(files.map((f) => f.media));
  const score = files.every((f) => f.score === files[0].score) ? files[0].score : undefined;
  const about: ReplaceAbout = {
    title: record.title,
    ...names,
    sizeBytes: files.reduce((sum, f) => sum + f.sizeBytes, 0),
    ...(score === undefined ? {} : { score }),
    facts: current,
    recycleBin: bin.bin,
    ...(bin.days === undefined ? {} : { binDays: bin.days }),
  };
  // Covers are addressed by their service's id, which not everyone may see.
  return { about: user.role === "admin" ? about : neutralArtwork(about), current, now, files };
}

/**
 * Why the release doesn't hold the episodes it would have to. The same rule as the start
 * (lib/media/replacements/start.ts), so that nothing is offered that it would refuse.
 */
function missingEpisodes(target: MonitorTarget, covers: Covers, now: TitleNow, files: FileNow[]): string | null {
  if (target.kind === "movie") return null;
  if (target.episodes && covers.fullSeason) return "It’s a whole season, not one episode";
  if (covers.fullSeason || (covers.fullSeason === undefined && covers.episodes.length === 0)) return null;
  const held = new Set(files.flatMap((f) => f.episodeIds));
  const needed = now.episodes.filter((e) => held.has(e.id)).map((e) => e.number);
  const has = new Set(covers.episodes.length > 0 ? covers.episodes : (target.episodes ?? []));
  if (!needed.every((n) => has.has(n))) return "Doesn’t hold every episode that would be replaced";
  return target.episodes && [...has].some((n) => !needed.includes(n)) ? "Holds more episodes than would be replaced" : null;
}

function judge(release: Release, read: Read, target: MonitorTarget, covers: Covers | undefined): CheckedRelease {
  const check = checkReplacement(read.current, release);
  const missing = covers ? missingEpisodes(target, covers, read.now, read.files) : null;
  const reasons = missing ? [missing, ...check.reasons] : check.reasons;
  const next = releaseFacts(release, read.current.runtimeSeconds);
  const gains: CheckedRelease["gains"] = [];
  if (read.current.dolbyVision === false && next.dolbyVision === true) gains.push("Dolby Vision");
  if (read.current.objectSound === "none" && (next.objectSound === "lossless" || next.objectSound === "lossy")) gains.push("Atmos");
  return {
    index: release.index,
    allowed: reasons.length === 0,
    reasons,
    warnings: check.warnings,
    text: plainRelease(release),
    savedBytes: read.about.sizeBytes - release.size,
    gains,
  };
}

/** The search's answer with the title, its files and the judgement of every release. */
export async function checkedSearch(user: AppUser, search: ReleaseSearch, asked: MonitorTarget | null, searchId: string | null): Promise<CheckedSearch> {
  // A poll that is still waiting needs no read: the first answer brought the title and its files.
  if (search.status === "expired" || (search.status !== "done" && !asked)) return search;
  const id = searchId ?? ("searchId" in search ? search.searchId : null);
  const target = asked ?? (id ? searchTarget(user, id) : undefined);
  if (!target) return search;
  let read: Read;
  try {
    read = await readCurrent(user, target);
  } catch (e) {
    // Without the files nothing can be judged; while searching, the next answer tries again.
    if (search.status !== "done") return search;
    if (e instanceof NotThere) return { status: "failed", message: e.message };
    const why = safeErrorText(e);
    console.warn(`[releases] check: ${logText(why)}`);
    return { status: "failed", message: `The current file couldn’t be read. ${user.role === "admin" ? why : "Please try again."}` };
  }
  if (search.status !== "done") return { ...search, about: read.about };
  const checks = search.releases.map((release) => judge(release, read, target, releaseToReplace(user, search.searchId, release.index)?.covers));
  return { ...search, about: read.about, checks };
}
