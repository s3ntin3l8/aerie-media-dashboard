"use client";
// ============================================================
// AERIE — System: the Traefik nodes, for admins
// Only the aggregator reports them, and only the nodes that route a
// configured service. Read-only.
// ============================================================
import React from "react";
import { useSnapshot } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { Icon } from "@/components/primitives";
import type { TraefikInstance } from "@/lib/types";

const STATES: Record<TraefikInstance["status"], { word: string; icon: string; tone: "ok" | "warn" | "bad" | "unknown" }> = {
  ok: { word: "Running", icon: "check", tone: "ok" },
  degraded: { word: "Unsteady", icon: "warning", tone: "warn" },
  unreachable: { word: "Not responding", icon: "error", tone: "bad" },
  unknown: { word: "Unknown", icon: "help", tone: "unknown" },
};

const counted = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export function TraefikNodes() {
  const traefikInstances = useSnapshot((s) => s.traefikInstances) ?? [];
  const allServices = useSnapshot((s) => s.allServices) ?? [];
  // The effective role: an admin previewing as a member doesn't see them either.
  const isAdmin = usePortal().role === "admin";
  if (!isAdmin || traefikInstances.length === 0) return null;
  const nameOf = (id: string) => allServices.find((s) => s.id === id)?.name ?? id;

  return (
    <section className="aerie-system-nodes" aria-labelledby="system-nodes">
      <div className="aerie-system-section-head">
        <h2 id="system-nodes">Traefik nodes</h2>
      </div>
      <ul>
        {traefikInstances.map((n) => {
          const state = STATES[n.status];
          const facts = [
            n.role,
            n.version && `v${n.version.replace(/^v/i, "")}`,
            n.counts && counted(n.counts.routers, "router"),
            n.counts && n.counts.warnings > 0 && counted(n.counts.warnings, "warning"),
          ].filter(Boolean).join(" · ");
          const serves = (n.serves ?? []).map(nameOf).join(", ");
          return (
            <li key={n.name}>
              <div>
                <strong>{n.name}</strong>
                {facts && <span>{facts}</span>}
                {serves && <span>Serves {serves}</span>}
              </div>
              <span className="aerie-system-state" data-tone={state.tone}>
                <span aria-hidden="true"><Icon name={state.icon} size={16} /></span>
                {state.word}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
