// ============================================================
// AERIE — the download queue as a non-admin may get it
// ============================================================
import "server-only";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { hiddenServices, neutralArtwork, type Hidden } from "@/lib/data/redact";
import { sourceAlias, sourceFromAlias } from "@/lib/sourceAlias";
import type { DownloadClientItem, DownloadItem, Downloads } from "@/lib/media/downloadTypes";
import type { AppUser } from "@/lib/types";

/** What a hidden service is called instead: by what it brings. */
const PLAIN_NAMES: Record<string, string> = { radarr: "Movies", sonarr: "Series" };

export async function downloadsForMember(downloads: Downloads, user: Pick<AppUser, "role" | "groups">): Promise<Downloads> {
  const [sees, configs] = await Promise.all([getServiceAccess(user), getServiceConfigs()]);
  const hidden = hiddenServices(configs, sees);
  return neutralArtwork({
    items: downloads.items.map((item) => redactItem(item, hidden)),
    sources: downloads.sources.map((s) =>
      hidden.has(s.id) ? { ...s, id: sourceAlias(s.id), name: PLAIN_NAMES[sourceFromAlias(s.id)] ?? "Downloads" } : s,
    ),
    importedToday: downloads.importedToday,
  });
}

/** Also for a visible service: its download client, indexer and messages can name hidden ones.
 *  The download id (a torrent hash or NZB id) names the release, so it stays here, also as part of `key`. */
export function redactItem({ downloadId: _downloadId, ...item }: DownloadItem, hidden: Hidden): DownloadItem {
  const keep = (text: string | undefined) => (hidden.mentions(text) ? undefined : text);
  const serviceId = hidden.has(item.serviceId) ? (sourceAlias(item.serviceId) as DownloadItem["serviceId"]) : item.serviceId;
  return {
    ...item,
    serviceId,
    key: `${serviceId}:q${item.queueIds[0]}`,
    clientName: keep(item.clientName),
    ...(item.client ? { client: redactClient(item.client, hidden) } : {}),
    indexer: keep(item.indexer),
    problem: hidden.mentions(item.problem) ? "Needs a look by an admin" : item.problem,
  };
}

/** Speed and "paused" are for everyone who reads downloads; the client's own id for no one here. */
function redactClient({ itemId: _itemId, serviceId, ...client }: DownloadClientItem, hidden: Hidden): DownloadClientItem {
  if (!serviceId) return client;
  return { ...client, serviceId: hidden.has(serviceId) ? (sourceAlias(serviceId) as DownloadClientItem["serviceId"]) : serviceId };
}
