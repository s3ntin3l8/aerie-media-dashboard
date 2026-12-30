// ============================================================
// AERIE — the cache keys of the library index (server-only)
// Apart from the index itself (lib/media/library.ts), so that whatever
// changes a title can clear it without loading it.
// ============================================================
import "server-only";
import { bustCachePrefix } from "@/lib/integrations/clients/cache";

type ArrId = "radarr" | "sonarr";

/** Everything the index keeps for one service has a key that starts with this. */
export const libraryKey = (service: ArrId): string => `library:${service}:`;

/** Call after changing titles, so the next read asks the service again. */
export function bustLibrary(service: ArrId): void {
  bustCachePrefix(libraryKey(service));
}
