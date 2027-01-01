// ============================================================
// AERIE — Listenarr upstream client (server-only)
// An audiobook *arr with its own /api/v1 (X-Api-Key), not the shared
// *arr API. Aerie reads its health warnings.
// ============================================================
import "server-only";
import { serviceClient } from "../serviceClient";
import { cached } from "./cache";
import type { HealthIssue } from "@/lib/types";

interface ListenarrHealthResponse {
  status?: string;
  downloadClients?: { clients?: { name?: string; status?: string; type?: string }[] };
  externalApis?: { apis?: { name?: string; status?: string; enabled?: boolean }[] };
}

/** `stale` as in arrHealth(). */
export async function listenarrHealth({ stale = true } = {}): Promise<HealthIssue[]> {
  return cached("health:listenarr", 3 * 60 * 1000, async () => {
    const { baseUrl, apiKey, json: afetchJson } = await serviceClient("listenarr");
    const d = await afetchJson<ListenarrHealthResponse>(`${baseUrl}/api/v1/system/health`, {
      service: "listenarr",
      headers: { "X-Api-Key": apiKey },
    });
    const out: HealthIssue[] = [];
    for (const c of d.downloadClients?.clients ?? []) {
      if ((c.status ?? "").toLowerCase() !== "connected")
        out.push({ svc: "listenarr", type: "error", message: `Download client ${c.name || c.type || "unknown"} is ${c.status || "unavailable"}` });
    }
    for (const a of d.externalApis?.apis ?? []) {
      if (a.enabled !== false && (a.status ?? "").toLowerCase() !== "connected")
        out.push({ svc: "listenarr", type: "warning", message: `${a.name || "External API"} is ${a.status || "unavailable"}` });
    }
    // Catch-all: surface a degraded overall status even when no component above explains it.
    if (out.length === 0 && d.status && d.status.toLowerCase() !== "healthy")
      out.push({ svc: "listenarr", type: "warning", message: `Listenarr reports status "${d.status}"` });
    return out;
  }, { stale });
}
