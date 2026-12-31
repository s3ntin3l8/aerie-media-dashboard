// ============================================================
// AERIE — one target is changed one step at a time (server-only)
// So two taps can't send a request, a report, an answer or a grab
// twice. Within this process only: Aerie runs as one.
// ============================================================
import "server-only";

// One store per process: Next may load server actions as separate modules.
const shared = globalThis as typeof globalThis & { __aerieReportQueues?: Map<number | string, Promise<unknown>> };
const queues = (shared.__aerieReportQueues ??= new Map());

/** A number is a report; other targets use a prefixed string. */
export function oneAtATime<T>(key: number | string, fn: () => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).then(fn, fn);
  const tail: Promise<unknown> = next.catch(() => {}).finally(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  queues.set(key, tail);
  return next;
}
