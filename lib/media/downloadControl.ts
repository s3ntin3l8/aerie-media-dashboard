// ============================================================
// AERIE — find the download a page showed (server-only)
// A page can be old: queue ids are reused and records disappear.
// The queue is read again, and what is found has to match what
// was shown before anything is done with it.
// ============================================================
import "server-only";
import { arrQueueAll, type ArrQueueEntry } from "@/lib/integrations/clients/arrQueueFull";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { clearDownloads, toItems } from "@/lib/media/downloads";
import type { DownloadItem, DownloadTarget } from "@/lib/media/downloadTypes";
import { sourceFromAlias } from "@/lib/sourceAlias";

export interface FoundDownload {
  serviceId: "sonarr" | "radarr";
  /** The service's configured name. Only for admins. */
  serviceName: string;
  /** Every queue record of the download, as it is now. */
  records: ArrQueueEntry[];
  item: DownloadItem;
}

/** The browser sends this, so nothing about its shape is taken for granted. */
export function isTarget(target: unknown): target is DownloadTarget {
  const t = target as Partial<DownloadTarget> | null | undefined;
  if (!t || typeof t.serviceId !== "string") return false;
  if (typeof t.shown?.title !== "string" || typeof t.shown.release !== "string") return false;
  if (t.downloadId !== undefined && typeof t.downloadId !== "string") return false;
  return Boolean(t.downloadId) || Number.isInteger(t.queueId);
}

/** The download as it is in the queue now, or null when it is gone. Throws when the queue can't be read. */
export async function findDownload(target: DownloadTarget): Promise<FoundDownload | null> {
  const serviceId = sourceFromAlias(target.serviceId);
  if (serviceId !== "sonarr" && serviceId !== "radarr") return null;
  const config = (await getServiceConfigs()).find((c) => c.id === serviceId);
  if (!config?.active || (await getServiceSecret(serviceId)) == null) return null;

  clearDownloads();
  const queue = await arrQueueAll(serviceId);
  // Someone who isn't an admin has no download id: their row is known by a queue id.
  const downloadId = target.downloadId || queue.find((r) => r.id === target.queueId)?.downloadId;
  const records = downloadId ? queue.filter((r) => r.downloadId === downloadId) : queue.filter((r) => r.id === target.queueId);
  const item = toItems(serviceId, records)[0];
  const same =
    item !== undefined &&
    records.some((r) => (r.title ?? "") === target.shown.release) &&
    records.some((r) => ((r.movie ?? r.series)?.title || r.title || "Unknown") === target.shown.title);
  return same ? { serviceId, serviceName: config.name, records, item } : null;
}
