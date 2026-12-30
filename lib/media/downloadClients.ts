// ============================================================
// AERIE — what the download clients say about a download (server-only)
// Radarr and Sonarr name a download by `downloadId`: the torrent
// hash in upper case, or for NZBGet the `drone` parameter they set,
// else the NZBID. Progress and time left are the client's too: Radarr
// and Sonarr refresh theirs only about once a minute. A client that
// doesn't answer never takes the queue away, only what it adds.
// ============================================================
import "server-only";
import { nzbgetItems, qbittorrentItems } from "@/lib/integrations/clients/download";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { fmtPercent } from "@/lib/format";
import { logText } from "@/lib/logText";
import type { DownloadItem } from "@/lib/media/downloadTypes";

export type ClientId = "nzbget" | "qbittorrent";

export interface ClientEntry {
  serviceId: ClientId;
  itemId: string;
  speedBps?: number;
  paused: boolean;
  pausable: boolean;
  /** Fetching right now. */
  active: boolean;
  /** The whole client is paused. */
  held?: boolean;
  /** How much of the download is still to be fetched, 0 to 1; absent when the client doesn't say. */
  leftShare?: number;
  /** Seconds left; absent when unknown. */
  etaSec?: number;
}

export interface ClientIndex {
  find(item: Pick<DownloadItem, "downloadId" | "protocol">): ClientEntry | undefined;
  /** A client that is set up didn't answer. */
  missing: boolean;
}

/** The queue is read every 3 s; so are the clients, but never for longer than this. */
const SHARE_MS = 3_000;
export const CLIENT_TIMEOUT_MS = 2_000;
/** A client that failed is left alone for this long. */
export const RETRY_MS = 30_000;

type Entries = Map<string, ClientEntry>;
interface Read {
  until: number;
  result: Promise<Entries | null>;
}
// One per process, as in ./downloads.ts.
const shared = globalThis as typeof globalThis & { __aerieClientReads?: Map<ClientId, Read> };
const reads = (shared.__aerieClientReads ??= new Map());

/** Ask the clients again on the next call, also one that failed. */
export function clearClientReads(): void {
  reads.clear();
}

async function nzbgetEntries(): Promise<Entries> {
  const { items, rate, held } = await nzbgetItems(CLIENT_TIMEOUT_MS);
  // NZBGet has one rate for the server: the groups it is fetching share it.
  const fetching = items.filter((i) => i.status === "DOWNLOADING");
  const connections = fetching.reduce((sum, i) => sum + i.activeDownloads, 0);
  return new Map(
    items.map((i) => {
      const active = i.status === "DOWNLOADING" && !held;
      const share = connections ? i.activeDownloads / connections : 1 / fetching.length;
      const paused = i.status === "PAUSED";
      const speedBps = active ? Math.round(rate * share) : 0;
      const sized = i.sizeMB && i.leftMB != null;
      return [
        i.drone ?? String(i.id),
        {
          serviceId: "nzbget",
          itemId: String(i.id),
          speedBps,
          leftShare: sized ? Math.min(1, i.leftMB! / i.sizeMB!) : undefined,
          etaSec: sized && speedBps && i.leftMB ? Math.round((i.leftMB * 1024 ** 2) / speedBps) : undefined,
          paused,
          // A finished group is being repaired or unpacked: there is nothing left to pause.
          pausable: !held && ["QUEUED", "PAUSED", "DOWNLOADING", "FETCHING"].includes(i.status),
          active,
          held,
        },
      ];
    }),
  );
}

async function qbittorrentEntries(): Promise<Entries> {
  const torrents = await qbittorrentItems(CLIENT_TIMEOUT_MS);
  return new Map(
    torrents.map((t) => {
      // "paused…" up to version 4, "stopped…" from 5.
      const paused = /^(paused|stopped)/.test(t.state);
      return [
        t.hash,
        {
          serviceId: "qbittorrent",
          itemId: t.hash,
          speedBps: paused ? 0 : t.speed,
          paused,
          pausable: t.progress < 1,
          active: t.state === "downloading" || t.state === "forcedDL",
          leftShare: 1 - Math.min(1, Math.max(0, t.progress)),
          etaSec: paused ? undefined : t.etaSec,
        },
      ];
    }),
  );
}

const READERS: Record<ClientId, () => Promise<Entries>> = { nzbget: nzbgetEntries, qbittorrent: qbittorrentEntries };

function within<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("did not answer in time")), CLIENT_TIMEOUT_MS);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** Null when the client couldn't be read. */
function read(id: ClientId): Promise<Entries | null> {
  const known = reads.get(id);
  if (known && Date.now() < known.until) return known.result;
  const entry: Read = {
    until: Date.now() + SHARE_MS,
    result: within(READERS[id]()).catch((e) => {
      console.warn(`[downloads] ${logText(e instanceof Error ? e.message : String(e))}`);
      entry.until = Date.now() + RETRY_MS;
      return null;
    }),
  };
  reads.set(id, entry);
  return entry.result;
}

/** As the snapshot does it: NZBGet may run without a password, qBittorrent needs its stored one. */
async function configured(): Promise<ClientId[]> {
  const configs = await getServiceConfigs();
  const ids = (Object.keys(READERS) as ClientId[]).filter((id) => configs.some((c) => c.id === id && c.active));
  const usable = await Promise.all(ids.map(async (id) => id === "nzbget" || (await getServiceSecret(id)) != null));
  return ids.filter((_, i) => usable[i]);
}

export async function readClients(): Promise<ClientIndex> {
  let ids: ClientId[] = [];
  let unknown = false;
  try {
    ids = await configured();
  } catch (e) {
    unknown = true;
    console.warn(`[downloads] ${logText(e instanceof Error ? e.message : String(e))}`);
  }
  const results = await Promise.all(ids.map(async (id) => [id, await read(id)] as const));
  const by = new Map(results);
  return {
    missing: unknown || results.some(([, entries]) => entries === null),
    find({ downloadId, protocol }) {
      if (!downloadId) return undefined;
      // Hashes differ in case between Radarr and the client; `drone` values don't.
      const torrent = protocol !== "usenet" ? by.get("qbittorrent")?.get(downloadId.toLowerCase()) : undefined;
      return torrent ?? (protocol !== "torrent" ? by.get("nzbget")?.get(downloadId) : undefined);
    },
  };
}

/**
 * The queue item with what its client says. Radarr and Sonarr learn of a pause or resume later
 * than the client, so for waiting and running downloads the client counts. Their progress and
 * time left are older too, so those are the client's in every state.
 */
export function withClient(item: DownloadItem, entry: ClientEntry | undefined): DownloadItem {
  if (!entry) return item;
  const { serviceId, itemId, speedBps, paused, pausable } = entry;
  const client = { serviceId, itemId, speedBps, paused, pausable };
  const { leftShare, etaSec } = entry;
  if (leftShare !== undefined) {
    item = { ...item, pct: fmtPercent(1 - leftShare, 1), leftBytes: Math.round(item.sizeBytes * leftShare), etaSec };
  }
  if (paused && (item.state === "downloading" || item.state === "queued")) return { ...item, state: "paused", etaSec: undefined, client };
  if (!paused && !entry.held && item.state === "paused") return { ...item, state: entry.active ? "downloading" : "queued", client };
  return { ...item, client };
}
