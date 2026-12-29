// ============================================================
// AERIE — is Aerie reachable? (client-safe)
// "offline": the device says it has no network. "unreachable": it has
// one, but Aerie's own health route doesn't answer. No third party is
// asked.
// ============================================================
export type Connection = "online" | "offline" | "unreachable";

const UNANSWERED = "aerie:unanswered";

/** For a poll that got no answer: the connection is checked at once. */
export function reportUnanswered(): void {
  window.dispatchEvent(new Event(UNANSWERED));
}

const noNetwork = () => navigator.onLine === false;

export async function probe(): Promise<Connection> {
  if (noNetwork()) return "offline";
  try {
    const res = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (res.ok) return "online";
  } catch {
    // Falls through.
  }
  return noNetwork() ? "offline" : "unreachable";
}

/** How often to ask again while Aerie is away. */
const RETRY_MS = 5000;

/** Calls `change` whenever the answer may have changed; returns the way to stop. */
export function watchConnection(change: (state: Connection) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let asking = false;
  let stopped = false;
  const check = async () => {
    if (asking) return;
    asking = true;
    clearTimeout(timer);
    const state = await probe();
    asking = false;
    if (stopped) return;
    change(state);
    if (state !== "online") timer = setTimeout(() => void check(), RETRY_MS);
  };
  const ask = () => void check();
  const events = ["online", "offline", UNANSWERED];
  events.forEach((name) => window.addEventListener(name, ask));
  if (noNetwork()) ask();
  return () => {
    stopped = true;
    clearTimeout(timer);
    events.forEach((name) => window.removeEventListener(name, ask));
  };
}
