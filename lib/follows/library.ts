// ============================================================
// AERIE — the series in the library, as Sonarr lists them (server-only)
// Never cached: a follow ends on what is read here. Throws when
// Sonarr isn't set up or doesn't answer.
// ============================================================
import "server-only";
import { arrGet } from "@/lib/integrations/clients/arr";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { IntegrationError } from "@/lib/integrations/http";

export interface LibrarySeries {
  tvdbId: number;
  tmdbId?: number;
  title?: string;
  year?: number;
}

/** Set up and switched on. */
export async function serviceOn(id: "sonarr" | "overseerr" | "tautulli" | "jellyfin"): Promise<boolean> {
  const configs = await getServiceConfigs();
  return configs.some((c) => c.id === id && c.active) && (await getServiceSecret(id)) != null;
}

async function read(path: string): Promise<LibrarySeries[]> {
  if (!(await serviceOn("sonarr"))) throw new IntegrationError("sonarr", "not set up");
  const list = await arrGet<LibrarySeries[]>("sonarr", path, 10_000);
  if (!Array.isArray(list)) throw new IntegrationError("sonarr", "no list of series");
  return list;
}

export const librarySeries = (): Promise<LibrarySeries[]> => read("/api/v3/series");

export async function inLibrary(tvdbId: number): Promise<boolean> {
  return (await read(`/api/v3/series?tvdbId=${tvdbId}`)).some((s) => s.tvdbId === tvdbId);
}
