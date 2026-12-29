// ============================================================
// AERIE — start the background check with the server (server-only)
// ============================================================
import "server-only";
import { JOBS } from "@/lib/background/jobs";
import { createScheduler, errorText } from "@/lib/background/scheduler";
import { ensureDb } from "@/lib/db/bootstrap";
import { env } from "@/lib/env";

// One per process: dev reloads load this module again.
const shared = globalThis as typeof globalThis & { __aerieBackground?: Promise<void> };

async function start(): Promise<void> {
  // Migrated before the first request: register() is awaited, so a job can't race the app's own bootstrap.
  await ensureDb().catch((e) => console.warn(`[background] database not ready: ${errorText(e)}`));
  createScheduler(JOBS).start();
}

/** Not in `next build`, not in tests, and not where nothing can be sent (the demo, AERIE_PUSH_OFF). */
export function startBackground(): Promise<void> {
  if (process.env.NEXT_PHASE === "phase-production-build" || process.env.NODE_ENV === "test" || env.pushOff) {
    return Promise.resolve();
  }
  return (shared.__aerieBackground ??= start());
}
