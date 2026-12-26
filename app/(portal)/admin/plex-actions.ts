"use server";
// ============================================================
// AERIE — Plex maintenance actions (server actions). Admin-guarded.
// Reads (libraries + butler tasks) load on demand when the admin opens the
// Plex Maintenance panel — deliberately NOT folded into getSnapshot(), which
// polls every 3–12s for every user. Mutations are fire-and-forget; the panel
// re-reads itself, so there's nothing in the Next cache to revalidate.
// ============================================================
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { runOperation, type Operation } from "@/lib/admin/operations";
import { isConfigured, getServiceSecret } from "@/lib/integrations/registry";
import {
  plexSections,
  plexButlerTasks,
  plexScanSection,
  plexAnalyzeSection,
  plexEmptyTrash,
  plexCleanBundles,
  plexOptimizeDb,
  plexRunButlerTask,
  type PlexSection,
  type PlexButlerTask,
} from "@/lib/integrations/clients";

export interface PlexPanelData {
  configured: boolean;
  hasToken: boolean;
  sections: PlexSection[];
  tasks: PlexButlerTask[];
  error?: string;
}

export type PlexActionResult = { ok: boolean; message: string };

async function run(op: Omit<Operation, "serviceId">, fn: () => Promise<void>, started: string): Promise<PlexActionResult> {
  // Outside the try: a non-admin gets a thrown `forbidden`, not an `ok: false` result.
  await requireAdmin();
  try {
    await runOperation({ ...op, serviceId: "plex" }, fn);
    return { ok: true, message: started };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Action failed" };
  }
}

/** On-demand read for the panel. Never throws to the client — returns flags + an optional error.
 *  Sections and butler tasks are read independently so a butler failure (e.g. no Plex Pass)
 *  still renders the library table. */
export async function getPlexPanelData(): Promise<PlexPanelData> {
  await requireAdmin();
  const configured = await isConfigured("plex");
  const hasToken = configured && Boolean(await getServiceSecret("plex"));
  if (!hasToken) return { configured, hasToken: false, sections: [], tasks: [] };
  const [sections, tasks] = await Promise.all([
    plexSections().catch(() => null),
    plexButlerTasks().catch(() => [] as PlexButlerTask[]),
  ]);
  return {
    configured,
    hasToken,
    sections: sections ?? [],
    tasks,
    error: sections === null ? "Could not reach Plex — check the URL and that the token is the server owner's." : undefined,
  };
}

export async function scanSectionAction(id: string, force = false): Promise<PlexActionResult> {
  return run(
    { action: force ? "Refresh metadata" : "Scan library", target: `Library ${id}` },
    () => plexScanSection(id, force),
    force ? "Metadata refresh started" : "Library scan started",
  );
}

export async function analyzeSectionAction(id: string): Promise<PlexActionResult> {
  return run({ action: "Analyze library", target: `Library ${id}` }, () => plexAnalyzeSection(id), "Analysis started");
}

export async function emptyTrashAction(id?: string): Promise<PlexActionResult> {
  return run(
    { action: "Empty trash", target: id ? `Library ${id}` : "All libraries" },
    () => plexEmptyTrash(id),
    id ? "Emptying trash" : "Emptying trash for all libraries",
  );
}

export async function cleanBundlesAction(): Promise<PlexActionResult> {
  return run({ action: "Clean bundles" }, () => plexCleanBundles(), "Clean bundles started");
}

export async function optimizeDbAction(): Promise<PlexActionResult> {
  return run({ action: "Optimize database" }, () => plexOptimizeDb(), "Database optimization started");
}

export async function runButlerTaskAction(name: string): Promise<PlexActionResult> {
  return run({ action: "Run scheduled task", target: name }, () => plexRunButlerTask(name), "Task started");
}
