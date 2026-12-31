// ============================================================
// AERIE — what Aerie knows about its connection to a service
// (pure, client-safe). The one place these texts are written: a
// service's page and the list of services show them.
// ============================================================
import { isTraefikSource, serviceRequiresKey } from "@/lib/servicePresets";
import { isDown } from "@/lib/systemProblems";
import type { Service } from "@/lib/types";

export type ConnectionKind = "off" | "down" | "key" | "no-key" | "unchecked" | "connected";
export type ConnectionTone = "bad" | "warn" | "good" | "quiet";

export interface Connection {
  kind: ConnectionKind;
  text: string;
  tone: ConnectionTone;
}

const CONNECTIONS: Record<ConnectionKind, Omit<Connection, "kind">> = {
  off: { text: "Turned off", tone: "quiet" },
  down: { text: "Not responding", tone: "bad" },
  key: { text: "Refuses its key", tone: "bad" },
  "no-key": { text: "No key, opens only", tone: "warn" },
  unchecked: { text: "Key saved, not checked", tone: "quiet" },
  connected: { text: "Connected", tone: "good" },
};

type Known = Pick<Service, "id" | "name" | "logoSlug" | "active" | "hasSecret" | "status" | "beats" | "keyRefused">;

/** A Traefik's API runs open or behind basic auth, whatever its logo says. */
const needsKey = (s: Known) => !isTraefikSource(s) && serviceRequiresKey(s.id, s.logoSlug);

function kindOf(s: Known): ConnectionKind | null {
  if (!s.active) return "off";
  if (isDown(s.beats)) return "down";
  if (s.keyRefused) return "key";
  const checked = s.status !== "unknown";
  if (!s.hasSecret && needsKey(s)) return "no-key";
  if (checked) return "connected";
  // Needs no key and nothing checks it: there is nothing true to say.
  return s.hasSecret ? "unchecked" : null;
}

export function connectionOf(s: Known): Connection | null {
  const kind = kindOf(s);
  if (!kind) return null;
  const { text, tone } = CONNECTIONS[kind];
  // One failed check doesn't make it "Not responding" (isDown), but it isn't called connected either.
  if (kind === "connected" && s.status !== "up") return { kind, text: "Last check failed", tone: "quiet" };
  return { kind, text, tone };
}
