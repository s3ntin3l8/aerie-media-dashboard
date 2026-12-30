// ============================================================
// AERIE — how a report's new download is going (server-only)
// Worked out from the queue and the history when the inbox is read,
// matched by download id. Only an import of that very download is
// "replaced", and a service that can't be read changes nothing.
// ============================================================
import "server-only";
import { atLeast } from "@/lib/auth/sections";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices, tagFor } from "@/lib/data/redact";
import { arrQueueAll } from "@/lib/integrations/clients/arrQueueFull";
import { cached } from "@/lib/integrations/clients/cache";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { importHref } from "@/lib/media/importTypes";
import type { ArrId } from "@/lib/media/monitoring";
import { newDownload, stateOfDownload, type Followed } from "@/lib/media/downloadFollow";
import { readHistory } from "@/lib/media/importHistory";
import { patchLink, readLinks, type ReplaceLink } from "@/lib/issues/replaceLink";
import { blockNotes, libraryNames } from "@/lib/issues/replaceText";
import type { Replacement } from "@/lib/issues/types";
import type { AppUser } from "@/lib/types";

/** Longer than the inbox's poll (15 s), so not every poll reads the queue again. */
const TTL = 20_000;

const read = <T,>(key: string, load: () => Promise<T>): Promise<T | null> =>
  cached(key, TTL, load).catch((e) => {
    console.warn(`[reports] download not read: ${logText(e)}`);
    return null;
  });

async function look(issueId: number, link: ReplaceLink): Promise<Followed> {
  // Once replaced, it stays so.
  if (link.state === "replaced") return { state: "replaced" };
  const [queue, history] = await Promise.all([
    read(`replace:queue:${link.service}`, () => arrQueueAll(link.service)),
    read(`replace:history:${link.service}:${link.recordId}`, () => readHistory(link.service, link.recordId)),
  ]);
  const downloadId = link.downloadId ?? newDownload(history ?? [], link);
  const seen = downloadId ? stateOfDownload(link, downloadId, queue, history, Date.now()) : null;
  if (downloadId !== link.downloadId || (seen && seen.state !== link.state)) {
    await patchLink(issueId, link.at, { downloadId, ...(seen ? { state: seen.state } : {}) });
  }
  return seen ?? { state: link.state ?? "coming" };
}

/** By report number, for the open reports among `issueIds` that wait for a download. */
export async function replacements(user: AppUser, issueIds: number[]): Promise<Map<number, Replacement>> {
  const out = new Map<number, Replacement>();
  const links = await readLinks();
  const wanted = issueIds.flatMap((id) => (links.has(id) ? [[id, links.get(id)!] as const] : []));
  if (wanted.length === 0) return out;
  const names = await libraryNames(user);
  const hidden = hiddenServices(await getServiceConfigs(), await getServiceAccess(user));
  const tag = (service: ArrId) => tagFor(service, hidden);
  await Promise.all(
    wanted.map(async ([id, link]) => {
      const { state, queueId } = await look(id, link);
      out.set(id, {
        state,
        notes: blockNotes(link.block, link.mayAlsoSearch, names[link.service]),
        ...(queueId !== undefined && atLeast(user.levels, "downloads", "write") ? { importHref: importHref(tag(link.service), queueId) } : {}),
      });
    }),
  );
  return out;
}
