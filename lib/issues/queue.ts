// ============================================================
// AERIE — one report is changed one step at a time (server-only)
// So two taps can't send an answer or grab a release twice. Within
// this process only: Aerie runs as one.
// ============================================================
import "server-only";

// One store per process: Next may load server actions as separate modules.
const shared = globalThis as typeof globalThis & { __aerieReportQueues?: Map<number, Promise<unknown>> };
const queues = (shared.__aerieReportQueues ??= new Map());

export function oneAtATime<T>(report: number, fn: () => Promise<T>): Promise<T> {
  const next = (queues.get(report) ?? Promise.resolve()).then(fn, fn);
  const tail: Promise<unknown> = next.catch(() => {}).finally(() => {
    if (queues.get(report) === tail) queues.delete(report);
  });
  queues.set(report, tail);
  return next;
}
