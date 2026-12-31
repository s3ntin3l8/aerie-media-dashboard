// ============================================================
// AERIE — Download client integrations (server-only)
// NZBGet (JSON-RPC) and qBittorrent (WebUI v2 cookie-session).
// ============================================================
import "server-only";
import { randomBytes, scryptSync } from "node:crypto";
import { IntegrationError } from "../http";
import { keyGeneration } from "../keyRefusals";
import { serviceClient, type ServiceClient } from "../serviceClient";
import { createAuthCache } from "../tokenCache";
import { fmtPercent } from "@/lib/format";
import { fmtEtaSeconds } from "./ui-helpers";
import type { QueueItem, NzbgetStatus, QbittorrentStats } from "@/lib/types";

// ── NZBGet — JSON-RPC download client ──────────────────────
// NZBGet has no API key: it authenticates with HTTP Basic auth
// (ControlUsername/ControlPassword), so the stored secret holds
// "username:password" (same convention as Beszel's email:password).
async function nzbgetRpc<T>(method: string, params: unknown[] = [], timeoutMs?: number): Promise<T> {
  const { baseUrl, apiKey, json: afetchJson } = await serviceClient("nzbget", { requireKey: false });
  // apiKey is null when NZBGet auth is disabled — omit the Authorization header.
  const hdrs: Record<string, string> = {};
  if (apiKey) hdrs.Authorization = `Basic ${Buffer.from(apiKey).toString("base64")}`;
  const res = await afetchJson<{ result: T }>(`${baseUrl}/jsonrpc`, {
    method: "POST",
    headers: hdrs,
    body: { method, params },
    timeoutMs,
  });
  return res.result;
}

interface NzbgetGroup {
  NZBName?: string;
  FileSizeMB?: number;
  RemainingSizeMB?: number;
  PausedSizeMB?: number;
  Status?: string;
}

/**
 * What is still to be fetched. The repair files NZBGet holds back count as remaining, also after
 * the download is done. In a paused group everything counts as paused, so there they can't be told apart.
 */
function nzbgetLeftMB(g: NzbgetGroup): number | undefined {
  if (g.RemainingSizeMB == null) return undefined;
  const held = g.Status === "PAUSED" ? 0 : (g.PausedSizeMB ?? 0);
  return Math.max(0, g.RemainingSizeMB - held);
}

export async function nzbgetQueue(): Promise<QueueItem[]> {
  const groups = await nzbgetRpc<NzbgetGroup[]>("listgroups");
  return (groups ?? []).map((g, i) => {
    // Per-item rate/ETA aren't exposed (DownloadRate is global — see nzbgetStatus),
    // so rows carry progress only; the panel header shows the server-wide rate.
    const left = nzbgetLeftMB(g);
    const pct = g.FileSizeMB && left != null ? fmtPercent(g.FileSizeMB - left, g.FileSizeMB) : 0;
    return { id: `nzbget-${i}`, title: g.NZBName || "(unnamed)", svc: "nzbget", pct, eta: "—", speed: "" };
  });
}

interface NzbgetStatusResponse {
  DownloadRate?: number; // bytes/sec
  RemainingSizeMB?: number;
  DownloadPaused?: boolean;
  ServerStandBy?: boolean;
  DownloadedSizeMB?: number;
  PostJobCount?: number;
  FreeDiskSpaceMB?: number;
  UpTimeSec?: number;
}

export async function nzbgetStatus(): Promise<NzbgetStatus> {
  const s = await nzbgetRpc<NzbgetStatusResponse>("status");
  return {
    downloadRate: s.DownloadRate ?? 0,
    remainingMB: s.RemainingSizeMB ?? 0,
    paused: s.DownloadPaused ?? false,
    standby: s.ServerStandBy ?? true,
    downloadedMB: s.DownloadedSizeMB ?? 0,
    postJobs: s.PostJobCount ?? 0,
    freeDiskMB: s.FreeDiskSpaceMB ?? 0,
    uptimeSec: s.UpTimeSec ?? 0,
  };
}

/** A group as pause/resume and the Downloads page need it. */
export interface NzbgetItem {
  id: number;
  /** The `drone` parameter Radarr and Sonarr set, if they did. */
  drone?: string;
  status: string;
  activeDownloads: number;
  /** MiB of the whole group and of what is still to be fetched. */
  sizeMB?: number;
  leftMB?: number;
}

export interface NzbgetItems {
  items: NzbgetItem[];
  /** bytes/sec, of the whole server */
  rate: number;
  /** The server as a whole is paused. */
  held: boolean;
}

interface NzbgetItemRecord extends NzbgetGroup {
  NZBID?: number;
  ActiveDownloads?: number;
  Parameters?: { Name?: string; Value?: unknown }[];
}

export async function nzbgetItems(timeoutMs?: number): Promise<NzbgetItems> {
  const [groups, status] = await Promise.all([
    nzbgetRpc<NzbgetItemRecord[]>("listgroups", [], timeoutMs),
    nzbgetRpc<NzbgetStatusResponse>("status", [], timeoutMs),
  ]);
  return {
    items: (groups ?? []).flatMap((g) => {
      if (!isNzbId(g.NZBID)) return [];
      const drone = g.Parameters?.find((p) => p.Name === "drone")?.Value;
      return [
        {
          id: g.NZBID,
          ...(drone ? { drone: String(drone) } : {}),
          status: g.Status ?? "",
          activeDownloads: g.ActiveDownloads ?? 0,
          sizeMB: g.FileSizeMB,
          leftMB: nzbgetLeftMB(g),
        },
      ];
    }),
    rate: status?.DownloadRate ?? 0,
    held: status?.DownloadPaused ?? false,
  };
}

const isNzbId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0;

/** Pause or resume one group. NZBGet answers `false` when it did nothing. */
export async function nzbgetSetPaused(id: number, paused: boolean): Promise<void> {
  if (!isNzbId(id)) throw new IntegrationError("nzbget", "not a download id");
  const done = await nzbgetRpc<boolean>("editqueue", [paused ? "GroupPause" : "GroupResume", "", [id]]);
  if (done !== true) throw new IntegrationError("nzbget", `refused to ${paused ? "pause" : "resume"} the download`);
}

/** The server-wide download limit in KB per second; `0` is none. `status` says bytes, `rate` takes KB. */
export async function nzbgetSpeedLimit(): Promise<number> {
  const bytes = (await nzbgetRpc<{ DownloadLimit?: number } | undefined>("status"))?.DownloadLimit;
  if (typeof bytes !== "number") throw new IntegrationError("nzbget", "didn't say its speed limit");
  // A limit under half a KB must not round to "no limit".
  return bytes > 0 ? Math.max(1, Math.round(bytes / 1024)) : 0;
}

export async function nzbgetSetSpeedLimit(kbps: number): Promise<void> {
  const done = await nzbgetRpc<boolean>("rate", [kbps]);
  if (done !== true) throw new IntegrationError("nzbget", "refused to set the speed limit");
}

// ── qBittorrent — WebUI v2 cookie-session download client ──
// qBittorrent has no API key: it authenticates via a form-POST login that returns
// a session cookie (SID in <5.x, QBT_SID_<port> in ≥5.x). The stored secret holds
// "username:password" (same colon-pair convention as NZBGet/Beszel). All subsequent
// API calls send that cookie plus Referer/Origin to satisfy qBittorrent's CSRF guard.

export function splitQbitCreds(apiKey: string): { username: string; password: string } {
  const i = apiKey.indexOf(":");
  if (i < 0) throw new IntegrationError("qbittorrent", "apiKey must be 'username:password'");
  return { username: apiKey.slice(0, i), password: apiKey.slice(i + 1) };
}

// qBittorrent ≥5.x renamed the session cookie from "SID" to "QBT_SID_<port>" to support
// multiple instances. We cache the full "name=value" string so callers send it verbatim.
/** TTL = 30 min; re-auth on 403/401 covers server-side expiry before that. */
const QBIT_SID_TTL = 30 * 60_000;
const qbitSidCache = createAuthCache<{ cookie: string; at: number }>({
  fresh: (v) => Date.now() - v.at < QBIT_SID_TTL - 30_000,
});

/** A refused sign-in isn't repeated for this long: qBittorrent bans an address that keeps trying. */
const QBIT_REFUSED_MS = 30 * 60_000;

// One per process: Next loads this module once for server actions and once more for route handlers.
// The keys are derived, so neither map holds a password.
const shared = globalThis as typeof globalThis & {
  __aerieQbitSalt?: Buffer;
  __aerieQbitLogins?: Map<string, Promise<string>>;
  __aerieQbitRefusals?: Map<string, { until: number; error: IntegrationError; generation: number }>;
};
const qbitLogins = (shared.__aerieQbitLogins ??= new Map());
const qbitRefusals = (shared.__aerieQbitRefusals ??= new Map());
// Shared like the maps, so both module instances derive the same key.
const qbitSalt = (shared.__aerieQbitSalt ??= randomBytes(16));

/** One address and account. scrypt because the password is part of it; a low cost, as every request derives it. */
const qbitKey = (baseUrl: string, username: string, password: string): string =>
  scryptSync(JSON.stringify([baseUrl, username, password]), qbitSalt, 32, { N: 1024 }).toString("hex");

// A poll asks several times with one client; the derivation blocks, so it is done once for it.
const qbitSvcKeys = new WeakMap<ServiceClient, string>();

/** A wrong password (`401`, or `200` without a cookie) or a banned address (`403`). */
const isRefusal = (e: unknown): e is IntegrationError =>
  // Not the service's own: a failed forward-auth token request says nothing about the password.
  e instanceof IntegrationError && e.service === "qbittorrent" && [200, 401, 403].includes(e.status ?? 0);

/** Sign in and return the session cookie, "name=value". */
async function qbitSignIn(svc: ServiceClient, username: string, password: string, timeoutMs?: number): Promise<string> {
  const base = svc.baseUrl;
  const url = `${base}/api/v2/auth/login`;
  const startedAt = performance.now();
  const res = await svc.raw(url, {
    signIn: true,
    service: "qbittorrent",
    method: "POST",
    timeoutMs,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Referer: base,
      Origin: base,
    },
    body: `username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`,
  });
  if (res.status === 403) throw new IntegrationError("qbittorrent", "IP temporarily banned by qBittorrent (too many failed logins)", 403);
  if (res.status === 401) {
    svc.signedIn(url, false, startedAt);
    throw new IntegrationError("qbittorrent", "Login failed — invalid credentials", 401);
  }
  const setCookie = res.headers.get("set-cookie") ?? "";
  // <5.x: "SID=…"; ≥5.x: "QBT_SID_<port>=…" — capture the full name=value pair.
  const cookieMatch = setCookie.match(/((?:QBT_SID_\w+|SID)=([^;]+))/);
  if (cookieMatch) {
    svc.signedIn(url, true, startedAt);
    return cookieMatch[1];
  }
  // qBittorrent up to 5.1 answers a wrong password with a 200 and no cookie.
  if (res.status === 200) svc.signedIn(url, false, startedAt);
  const why = res.status === 200 ? "invalid credentials" : `HTTP ${res.status} without a session cookie`;
  throw new IntegrationError("qbittorrent", `Login failed — ${why}`, res.status);
}

/**
 * One sign-in at a time per address and account, forced renewals included. After a refusal
 * callers get that error again for 30 minutes, without a request. Saving the service ends that,
 * so the next poll signs in once and says again whether the password is refused.
 */
function qbitLogin(key: string, signIn: () => Promise<string>): Promise<string> {
  const refused = qbitRefusals.get(key);
  const generation = keyGeneration("qbittorrent");
  if (refused && Date.now() < refused.until && refused.generation === generation) return Promise.reject(refused.error);
  let login = qbitLogins.get(key);
  if (!login) {
    login = signIn()
      .catch((e) => {
        if (isRefusal(e)) {
          qbitRefusals.set(key, { until: Date.now() + QBIT_REFUSED_MS, error: e, generation });
          // Otherwise a session that ran out would still be sent.
          qbitSidCache.clear(key);
        }
        throw e;
      })
      .finally(() => qbitLogins.delete(key));
    qbitLogins.set(key, login);
  }
  return login;
}

/**
 * Obtain a valid qBittorrent session cookie string (e.g. "QBT_SID_8080=abc…"),
 * caching it until 30 s before expiry. Returns the full "name=value" pair.
 */
async function qbitAuth(svc: ServiceClient, force = false, timeoutMs?: number): Promise<string> {
  const { username, password } = splitQbitCreds(svc.apiKey ?? "");
  let key = qbitSvcKeys.get(svc);
  if (!key) qbitSvcKeys.set(svc, (key = qbitKey(svc.baseUrl, username, password)));
  const { cookie } = await qbitSidCache.get(
    key,
    async () => ({ cookie: await qbitLogin(key, () => qbitSignIn(svc, username, password, timeoutMs)), at: Date.now() }),
    force,
  );
  return cookie;
}

/**
 * Authenticated JSON GET against qBittorrent, with one re-auth retry on 403/401
 * (expired SID). Sends Cookie + Referer + Origin on every request.
 */
async function qbitGet<T>(svc: ServiceClient, path: string, timeoutMs?: number): Promise<T> {
  const base = svc.baseUrl;
  const cookie = await qbitAuth(svc, false, timeoutMs);
  try {
    return await svc.json<T>(`${base}${path}`, { service: "qbittorrent", timeoutMs, headers: { Cookie: cookie, Referer: base, Origin: base } });
  } catch (e) {
    if (e instanceof IntegrationError && (e.status === 403 || e.status === 401)) {
      const fresh = await qbitAuth(svc, true, timeoutMs);
      return await svc.json<T>(`${base}${path}`, {
        service: "qbittorrent",
        timeoutMs,
        headers: { Cookie: fresh, Referer: base, Origin: base },
      });
    }
    throw e;
  }
}


interface QbitTorrentRecord {
  hash?: string;
  name?: string;
  progress?: number;   // 0–1
  eta?: number;        // seconds; 8640000 = no ETA / stalled
  dlspeed?: number;    // bytes/sec
  state?: string;      // "downloading" | "stalledDL" | "metaDL" | "uploading" | "stalledUP" | …
}

interface QbitTransferInfo {
  dl_info_speed?: number;   // bytes/sec
  up_info_speed?: number;   // bytes/sec
  dl_info_data?: number;    // bytes this session
  up_info_data?: number;    // bytes this session
  connection_status?: string; // "connected" | "firewalled" | "disconnected"
}

const QBIT_DOWNLOADING_STATES = new Set(["downloading", "stalledDL", "metaDL", "forcedDL", "queuedDL"]);
const QBIT_SEEDING_STATES = new Set(["uploading", "stalledUP", "forcedUP", "queuedUP"]);
/** ETA sentinel (qBittorrent uses 8640000 = 100 days for "no ETA / stalled"). */
const QBIT_ETA_SENTINEL = 8_640_000;

export async function qbittorrentQueue(): Promise<QueueItem[]> {
  const svc = await serviceClient("qbittorrent");
  const torrents = await qbitGet<QbitTorrentRecord[]>(svc, "/api/v2/torrents/info");
  return (torrents ?? []).map((t) => {
    const pct = fmtPercent(t.progress ?? 0, 1);
    const etaSec = t.eta ?? 0;
    return {
      id: `qbittorrent-${t.hash ?? Math.random()}`,
      title: t.name || "(unnamed)",
      svc: "qbittorrent",
      pct,
      eta: etaSec > 0 && etaSec < QBIT_ETA_SENTINEL ? fmtEtaSeconds(etaSec) : "—",
      speed: (t.dlspeed ?? 0) > 0 ? `${((t.dlspeed ?? 0) / 1_048_576).toFixed(1)} MB/s` : "",
    };
  });
}

export async function qbittorrentStats(): Promise<QbittorrentStats> {
  const svc = await serviceClient("qbittorrent");
  const [info, torrents] = await Promise.all([
    qbitGet<QbitTransferInfo>(svc, "/api/v2/transfer/info"),
    qbitGet<QbitTorrentRecord[]>(svc, "/api/v2/torrents/info"),
  ]);
  const list = torrents ?? [];
  return {
    dlSpeed: info.dl_info_speed ?? 0,
    upSpeed: info.up_info_speed ?? 0,
    downloaded: info.dl_info_data ?? 0,
    uploaded: info.up_info_data ?? 0,
    downloading: list.filter((t) => QBIT_DOWNLOADING_STATES.has(t.state ?? "")).length,
    seeding: list.filter((t) => QBIT_SEEDING_STATES.has(t.state ?? "")).length,
    torrents: list.length,
    connectionStatus: info.connection_status ?? "unknown",
  };
}

/** A torrent as pause/resume and the Downloads page need it. */
export interface QbitItem {
  /** lower case, as qBittorrent's own API writes it */
  hash: string;
  state: string;
  /** bytes/sec */
  speed: number;
  /** 0 to 1 */
  progress: number;
  /** Seconds left; absent when qBittorrent doesn't know. */
  etaSec?: number;
}

/** A v1 or v2 info hash. Keeps `all` and an empty `hashes` from ever being sent. */
const HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export async function qbittorrentItems(timeoutMs?: number): Promise<QbitItem[]> {
  const svc = await serviceClient("qbittorrent");
  const torrents = await qbitGet<QbitTorrentRecord[]>(svc, "/api/v2/torrents/info", timeoutMs);
  return (torrents ?? []).flatMap((t) => {
    const hash = t.hash?.toLowerCase() ?? "";
    const eta = t.eta ?? 0;
    const etaSec = eta > 0 && eta < QBIT_ETA_SENTINEL ? eta : undefined;
    return HASH.test(hash) ? [{ hash, state: t.state ?? "", speed: t.dlspeed ?? 0, progress: t.progress ?? 0, etaSec }] : [];
  });
}

/** A form POST, signing in again once when the session ran out. The caller reads the status. */
async function qbitPost(svc: ServiceClient, path: string, body: string): Promise<Response> {
  const base = svc.baseUrl;
  const post = async (force: boolean) =>
    svc.raw(`${base}${path}`, {
      service: "qbittorrent",
      method: "POST",
      headers: {
        Cookie: await qbitAuth(svc, force),
        "Content-Type": "application/x-www-form-urlencoded",
        Referer: base,
        Origin: base,
      },
      body,
    });
  const res = await post(false);
  return res.status === 401 || res.status === 403 ? post(true) : res;
}

/** Whether the "alternative speed limits" set in qBittorrent's options are on: `1` or `0`. */
export async function qbittorrentAltLimits(): Promise<0 | 1> {
  const mode = Number(await qbitGet<unknown>(await serviceClient("qbittorrent"), "/api/v2/transfer/speedLimitsMode"));
  if (mode !== 0 && mode !== 1) throw new IntegrationError("qbittorrent", "didn't say which speed limits are on");
  return mode;
}

export async function qbittorrentSetAltLimits(mode: 0 | 1): Promise<void> {
  const svc = await serviceClient("qbittorrent");
  let res = await qbitPost(svc, "/api/v2/transfer/setSpeedLimitsMode", `mode=${mode}`);
  // Before 4.5 there is only a toggle, so it is pressed only when the state differs.
  if (res.status === 404) {
    if ((await qbittorrentAltLimits()) === mode) return;
    res = await qbitPost(svc, "/api/v2/transfer/toggleSpeedLimitsMode", "");
  }
  if (!res.ok) throw new IntegrationError("qbittorrent", `HTTP ${res.status}`, res.status);
}

/**
 * Pause or resume one torrent. qBittorrent 5 says stop/start, version 4 pause/resume and answers
 * `404` to the new paths. It also answers 200 for a hash it doesn't know, so the caller has to have
 * seen the torrent right before.
 */
export async function qbittorrentSetPaused(hash: string, paused: boolean): Promise<void> {
  if (!HASH.test(hash)) throw new IntegrationError("qbittorrent", "not a torrent hash");
  const svc = await serviceClient("qbittorrent");
  const send = (verb: string) => qbitPost(svc, `/api/v2/torrents/${verb}`, `hashes=${hash}`);
  let res = await send(paused ? "stop" : "start");
  if (res.status === 404) res = await send(paused ? "pause" : "resume");
  if (!res.ok) throw new IntegrationError("qbittorrent", `HTTP ${res.status}`, res.status);
}
