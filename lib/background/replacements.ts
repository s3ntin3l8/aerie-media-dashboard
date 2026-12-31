// ============================================================
// AERIE — job `replacements`: follow chosen releases (server-only)
// The rows say where each one stands, so a restart continues where
// it was. The work is in lib/media/replacements/.
// ============================================================
import "server-only";
import type { Job } from "@/lib/background/scheduler";
import { followReplacements } from "@/lib/media/replacements/follow";

export const replacementsJob: Job = { name: "replacements", run: followReplacements };
