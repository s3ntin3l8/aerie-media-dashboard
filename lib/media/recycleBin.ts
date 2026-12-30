// ============================================================
// AERIE — the recycle bin of Radarr and Sonarr (server-only)
// Where deleted and replaced files go. The path is a path on their
// server: it never goes to the browser or into the log.
// ============================================================
import "server-only";
import { safeErrorText } from "@/lib/admin/operations";
import { arrGet } from "@/lib/integrations/clients/arr";
import { logText } from "@/lib/logText";
import type { ArrId } from "@/lib/media/monitoring";

const TIMEOUT_MS = 8_000;

/** The folder, "" when there is no recycle bin, null when the setting can't be read. */
export async function recycleBinPath(service: ArrId): Promise<string | null> {
  try {
    const settings = await arrGet<{ recycleBin?: unknown }>(service, "/api/v3/config/mediamanagement", TIMEOUT_MS);
    return typeof settings?.recycleBin === "string" ? settings.recycleBin.trim() : null;
  } catch (e) {
    console.warn(`[recycle-bin] ${service}: ${logText(safeErrorText(e))}`);
    return null;
  }
}

/** Whether deleted files are kept somewhere; null when that can't be read. */
export async function recycleBin(service: ArrId): Promise<boolean | null> {
  const path = await recycleBinPath(service);
  return path === null ? null : path !== "";
}
