// ============================================================
// AERIE — the background scheduler (server-only)
// Runs every registered job every 60 seconds. A job never overlaps itself,
// has 45 seconds, and a failing one doesn't stop the others.
//
// A job has a name and `run(signal)`. The signal aborts when the time is up:
// from then on it must write and send nothing. `jobState(name, signal)`
// (./state.ts) refuses writes by itself; before sending, go through its
// `once()`. Register a job by adding it to ./jobs.ts.
// ============================================================
import "server-only";

export const INTERVAL_MS = 60_000;
export const TIMEOUT_MS = 45_000;

export interface Job {
  /** Lower case letters and dashes; also the prefix of its state keys. */
  name: string;
  run: (signal: AbortSignal) => Promise<void>;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function createScheduler(jobs: readonly Job[]) {
  // Held until the job's promise settles, not until its time is up: a hung job can't run twice.
  const running = new Set<string>();
  let timer: ReturnType<typeof setInterval> | undefined;

  const run = async (job: Job) => {
    const controller = new AbortController();
    const limit = setTimeout(() => {
      console.warn(`[background] "${job.name}" took longer than ${TIMEOUT_MS / 1000} seconds`);
      controller.abort(new Error("out of time"));
    }, TIMEOUT_MS);
    try {
      await job.run(controller.signal);
    } catch (e) {
      console.warn(`[background] "${job.name}" failed: ${errorText(e)}`);
    } finally {
      clearTimeout(limit);
      running.delete(job.name);
    }
  };

  const tick = () => {
    for (const job of jobs) {
      if (running.has(job.name)) continue;
      running.add(job.name);
      void run(job);
    }
  };

  return {
    tick,
    start() {
      if (timer) return;
      tick();
      timer = setInterval(tick, INTERVAL_MS);
      timer.unref?.();
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
  };
}
