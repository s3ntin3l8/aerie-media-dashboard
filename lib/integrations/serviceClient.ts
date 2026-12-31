// ============================================================
// AERIE — per-service request client (server-only)
// One place that owns everything needed to reach an upstream service: its
// baseUrl, decrypted apiKey, the self-signed-TLS preference, and any authentik
// forward-auth — all resolved ONCE per call. Clients build their app-specific
// auth header (X-Api-Key / Bearer / query-param / cookie / …) from `apiKey`,
// but no longer repeat `service:` / `insecureTls:` / the forward-auth wiring.
// ============================================================
import "server-only";
import { fetchJson, fetchRaw, IntegrationError, type HttpOpts } from "./http";
import { getServiceCredentials } from "./registry";
import { getForwardAuthConfig, forwardAuthHeaders } from "./forwardAuth";
import { keyAddress, keyGeneration, noteKeyAnswer } from "./keyRefusals";

/** Request options for a ServiceClient call: HttpOpts minus the bits the client owns.
 *  `service` (the log label) defaults to the service id; override only when a friendlier
 *  label helps. `path` is appended to baseUrl unless it's already an absolute URL. */
export type ServiceReqOpts = Omit<HttpOpts, "service" | "insecureTls"> & {
  service?: string;
  /** The address answers without a key, so its success says nothing about ours. */
  keyless?: boolean;
  /** `raw` only: the caller reads the answer itself and reports it with `signedIn`. */
  signIn?: boolean;
};

export interface ServiceClient {
  id: string;
  baseUrl: string;        // trailing slash stripped
  apiKey: string | null;  // decrypted; null only when constructed with requireKey:false
  insecureTls: boolean;
  json<T>(path: string, opts?: ServiceReqOpts): Promise<T>;
  raw(path: string, opts?: ServiceReqOpts): Promise<Response>;
  /** Report whether a sign-in with the stored secret, started at `startedAt`, worked. */
  signedIn(path: string, accepted: boolean, startedAt: number): void;
}

const joinUrl = (baseUrl: string, path: string) => (/^https?:\/\//i.test(path) ? path : `${baseUrl}${path}`);

/**
 * Build a request client for a configured service. Resolves credentials + forward-auth config
 * once; `json`/`raw` then apply the service id (for forward-auth), insecureTls and the log label
 * automatically, merging the forward-auth Authorization LAST (it wins over the app's own), and
 * re-minting + retrying once on a bearer 401/403.
 *
 * `requireKey` (default true) throws when no apiKey is stored — matching the old `creds()` guard;
 * pass `false` for key-optional sources (gatus, prometheus, loki, traefik/agregarr public).
 */
export async function serviceClient(id: string, opts?: { requireKey?: true }): Promise<ServiceClient & { apiKey: string }>;
export async function serviceClient(id: string, opts: { requireKey: false }): Promise<ServiceClient>;
export async function serviceClient(id: string, opts: { requireKey?: boolean } = {}): Promise<ServiceClient> {
  const { requireKey = true } = opts;
  // Before the credentials: an answer for settings saved meanwhile must not be remembered.
  const generation = keyGeneration(id);
  const c = await getServiceCredentials(id);
  if (!c) throw new IntegrationError(id, "not configured");
  if (requireKey && !c.apiKey) throw new IntegrationError(id, "not configured (no API key)");
  const baseUrl = c.baseUrl.replace(/\/$/, "");
  const insecureTls = c.insecureTls;
  const faCfg = await getForwardAuthConfig(id);

  const buildOpts = async (o: ServiceReqOpts, force: boolean): Promise<HttpOpts> => ({
    ...o,
    service: o.service ?? id,
    insecureTls,
    headers: { ...o.headers, ...(faCfg ? await forwardAuthHeaders(id, faCfg, force) : {}) },
  });

  // Only a stored key, sent to the service's own address with no sign-in in front of it, can be refused.
  const own = (url: string) => url === baseUrl || url.startsWith(`${baseUrl}/`) || url.startsWith(`${baseUrl}?`);
  const note = (url: string, method: string, accepted: boolean, startedAt: number, signIn?: boolean) => {
    if (!c.apiKey || faCfg || !own(url)) return;
    noteKeyAnswer(id, { generation, address: keyAddress(method, url), accepted, startedAt, signIn });
  };

  return {
    id,
    baseUrl,
    apiKey: c.apiKey,
    insecureTls,
    async json<T>(path: string, o: ServiceReqOpts = {}): Promise<T> {
      const url = joinUrl(baseUrl, path);
      const run = async (force: boolean) => fetchJson<T>(url, await buildOpts(o, force));
      const startedAt = performance.now();
      try {
        const answer = await run(false);
        if (!o.keyless) note(url, o.method ?? "GET", true, startedAt);
        return answer;
      } catch (e) {
        if (e instanceof IntegrationError && e.status === 401) note(url, o.method ?? "GET", false, startedAt);
        // A bearer outpost can expire mid-poll; re-mint once and retry. (No retry for raw — its
        // callers, e.g. qBittorrent login, inspect status themselves.)
        if (faCfg?.method === "bearer" && e instanceof IntegrationError && (e.status === 401 || e.status === 403)) {
          return run(true);
        }
        throw e;
      }
    },
    async raw(path: string, o: ServiceReqOpts = {}): Promise<Response> {
      const url = joinUrl(baseUrl, path);
      const startedAt = performance.now();
      const res = await fetchRaw(url, await buildOpts(o, false));
      if (!o.signIn && (res.status === 401 || (res.ok && !o.keyless))) note(url, o.method ?? "GET", res.ok, startedAt);
      return res;
    },
    signedIn(path: string, accepted: boolean, startedAt: number) {
      note(joinUrl(baseUrl, path), "POST", accepted, startedAt, true);
    },
  };
}
