// ============================================================
// AERIE — "6 of 10 episodes" for partly available series
// ============================================================
import "server-only";
import { sonarrEpisodeCounts } from "@/lib/integrations/clients";
import { getServiceConfigs } from "@/lib/integrations/registry";
import type { EpisodeCount } from "@/lib/types";

/** A request says it with a flag, a title with its state. */
type Series = { partial?: boolean; state?: string | null; arrId?: number };

const isPartial = (s: Series) => s.partial === true || s.state === "partial";

/**
 * Add Sonarr's episode counts to partly available series. Without Sonarr, without a match, or when
 * the figures don't describe a partial series, the item stays without one: no number is made up.
 */
export async function withEpisodeCounts<T extends Series>(items: T[]): Promise<(T & { episodes?: EpisodeCount })[]> {
  if (!items.some((i) => isPartial(i) && i.arrId != null)) return items;
  // A switched-off Sonarr is not asked.
  const on = await getServiceConfigs().then((configs) => configs.some((c) => c.id === "sonarr" && c.active)).catch(() => false);
  if (!on) return items;
  const counts = await sonarrEpisodeCounts().catch(() => null);
  if (!counts) return items;
  return items.map((item) => {
    const c = isPartial(item) && item.arrId != null ? counts.get(item.arrId) : undefined;
    return c && c.have > 0 && c.have < c.total ? { ...item, episodes: c } : item;
  });
}
