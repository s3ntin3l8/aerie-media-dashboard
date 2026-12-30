// ============================================================
// AERIE — add a title to Radarr or Sonarr (server-only)
// The choices a person gets, and the write itself. Callers check
// `library` write first. The browser sends ids and choices only.
// ============================================================
import "server-only";
import { runOperation } from "@/lib/admin/operations";
import { arrGet, arrSend } from "@/lib/integrations/clients/arr";
import { bustCache, cached } from "@/lib/integrations/clients/cache";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { IntegrationError } from "@/lib/integrations/http";
import { MONITOR_CHOICES, type AddRequest, type MonitorChoice } from "@/lib/media/addTypes";
import { bustMonitoring, NotThere, type ArrId } from "@/lib/media/monitoring";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import type { TitleKind } from "@/lib/media/titleTypes";

const TIMEOUT_MS = 8_000;
/** A lookup goes on to the metadata server; the whole list is slow. */
const LOOKUP_TIMEOUT_MS = 15_000;
const LIST_TIMEOUT_MS = 30_000;
const USAGE_TTL_MS = 10 * 60_000;

const arrOf = (kind: TitleKind): ArrId => (kind === "movie" ? "radarr" : "sonarr");
const nameOf = (service: ArrId) => (service === "radarr" ? "Radarr" : "Sonarr");
const positive = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

/** A copy with only the fields of a request, or null for anything a browser shouldn't send. */
export function parseAdd(value: unknown): AddRequest | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  const { kind, id, profileId, folderId, monitor, search } = r;
  if ((kind !== "movie" && kind !== "series") || !positive(id) || !positive(profileId) || !positive(folderId)) return null;
  if (typeof search !== "boolean") return null;
  if (kind === "movie") return { kind, id, profileId, folderId, search };
  if (!MONITOR_CHOICES.includes(monitor as MonitorChoice)) return null;
  return { kind, id, profileId, folderId, search, monitor: monitor as MonitorChoice };
}

async function setUp(service: ArrId): Promise<void> {
  const configs = await getServiceConfigs();
  if (!configs.some((c) => c.id === service && c.active) || (await getServiceSecret(service)) == null) {
    throw new Error(`${nameOf(service)} is not set up`);
  }
}

interface Profile {
  id: number;
  name: string;
}
interface RootFolder {
  id: number;
  path: string;
  freeSpace?: number;
  accessible?: boolean;
}

async function choices(service: ArrId): Promise<{ profiles: Profile[]; folders: RootFolder[] }> {
  const [profiles, folders] = await Promise.all([
    arrGet<Profile[]>(service, "/api/v3/qualityprofile", TIMEOUT_MS),
    arrGet<RootFolder[]>(service, "/api/v3/rootfolder", TIMEOUT_MS),
  ]);
  return { profiles, folders: folders.filter((f) => f.accessible !== false) };
}

interface Held {
  qualityProfileId?: number;
  rootFolderPath?: string;
  path?: string;
}

const trimmed = (path: string) => path.replace(/[/\\]+$/, "");

/** The value most of the list has. */
function most(values: (number | undefined)[]): number | undefined {
  const count = new Map<number, number>();
  for (const v of values) if (v !== undefined) count.set(v, (count.get(v) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** What the service's own titles mostly use; the first of each when that can't be read. */
async function mostUsed(service: ArrId, profiles: Profile[], folders: RootFolder[]): Promise<{ profileId?: number; folderId?: number }> {
  let held: Held[] = [];
  try {
    held = await cached(`add:usage:${service}`, USAGE_TTL_MS, async () => {
      const list = await arrGet<Held[]>(service, service === "radarr" ? "/api/v3/movie" : "/api/v3/series", LIST_TIMEOUT_MS);
      return list.map(({ qualityProfileId, rootFolderPath, path }) => ({ qualityProfileId, rootFolderPath, path }));
    });
  } catch (e) {
    console.warn(`[add] ${service} titles: ${e instanceof Error ? e.message : String(e)}`);
  }
  const folderOf = (t: Held) =>
    folders.find((f) =>
      t.rootFolderPath
        ? trimmed(f.path) === trimmed(t.rootFolderPath)
        : t.path?.startsWith(`${trimmed(f.path)}/`) || t.path?.startsWith(`${trimmed(f.path)}\\`),
    )?.id;
  return {
    profileId: most(held.map((t) => profiles.find((p) => p.id === t.qualityProfileId)?.id)) ?? profiles[0]?.id,
    folderId: most(held.map(folderOf)) ?? folders[0]?.id,
  };
}

/** The choices for one kind, with real folder paths. */
export async function addChoices(kind: TitleKind) {
  const service = arrOf(kind);
  await setUp(service);
  const { profiles, folders } = await choices(service);
  return { profiles: profiles.map(({ id, name }) => ({ id, name })), folders, ...(await mostUsed(service, profiles, folders)) };
}

interface Resource {
  id?: number;
  tmdbId?: number;
  tvdbId?: number;
  title?: string;
}

const matches = (request: AddRequest) => (r: Resource) => (request.kind === "movie" ? r.tmdbId : r.tvdbId) === request.id;

async function held(service: ArrId, request: AddRequest): Promise<Resource | undefined> {
  const path = request.kind === "movie" ? `/api/v3/movie?tmdbId=${request.id}` : `/api/v3/series?tvdbId=${request.id}`;
  return (await arrGet<Resource[]>(service, path, TIMEOUT_MS)).find(matches(request));
}

/** The title as the service's own lookup knows it, which is what gets sent back. */
async function lookUp(service: ArrId, request: AddRequest): Promise<Resource> {
  let found: Resource | undefined;
  try {
    found =
      request.kind === "movie"
        ? await arrGet<Resource>(service, `/api/v3/movie/lookup/tmdb?tmdbId=${request.id}`, LOOKUP_TIMEOUT_MS)
        : (await arrGet<Resource[]>(service, `/api/v3/series/lookup?term=tvdb:${request.id}`, LOOKUP_TIMEOUT_MS)).find(matches(request));
  } catch (e) {
    if (!(e instanceof IntegrationError && e.status === 404)) throw e;
  }
  if (!found?.title || !matches(request)(found)) throw new NotThere("That title couldn’t be found.");
  return found;
}

/** Add it. Throws NotThere (a message for anyone) or the upstream's error. */
export async function addToArr(request: AddRequest): Promise<void> {
  const service = arrOf(request.kind);
  await setUp(service);
  const there = await held(service, request);
  if (there) throw new NotThere(`${there.title ?? "This title"} is already in the library.`);
  const [found, { profiles, folders }] = await Promise.all([lookUp(service, request), choices(service)]);
  if (!profiles.some((p) => p.id === request.profileId)) throw new NotThere("That quality profile is no longer there.");
  const folder = folders.find((f) => f.id === request.folderId);
  if (!folder) throw new NotThere("That folder is no longer there.");

  const common = { ...found, qualityProfileId: request.profileId, rootFolderPath: folder.path, monitored: true };
  const body =
    request.kind === "movie"
      ? { ...common, minimumAvailability: "released", addOptions: { searchForMovie: request.search } }
      : { ...common, seasonFolder: true, addOptions: { monitor: request.monitor, searchForMissingEpisodes: request.search } };

  const target: MonitorTarget =
    request.kind === "movie" ? { kind: "movie", tmdbId: request.id } : { kind: "series", tvdbId: request.id };
  let recordId: number | undefined;
  try {
    const added = await runOperation(
      { action: "Add", serviceId: service, target: found.title, section: "library" },
      () => arrSend<Resource | undefined>(service, "POST", `/api/v3/${request.kind}`, body),
    );
    recordId = added?.id;
  } finally {
    // Also after a failure: a timed-out write may still have happened.
    bustMonitoring(target, recordId);
    // The next preselection counts this one too.
    bustCache(`add:usage:${service}`);
    // Lists find a series' page through Sonarr's own list.
    if (service === "sonarr") bustCache("title:seriesids:sonarr");
  }
}
