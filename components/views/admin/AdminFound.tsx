"use client";
// ============================================================
// AERIE — Admin · Services: addresses Traefik routes that are no
// service yet. Add opens the new service's page filled in; Ignore
// stops suggesting an address until it is brought back.
// ============================================================
import React, { useState, useTransition } from "react";
import Link from "next/link";
import { dismissTraefikHost, restoreTraefikHost } from "@/app/(portal)/admin/actions";
import { usePatchData, useSnapshot } from "@/components/portal/DataProvider";
import { Icon } from "@/components/primitives";
import { foundServicePath } from "@/lib/admin/serviceForm";

export function AdminFound() {
  const traefikDiscovered = useSnapshot((s) => s.traefikDiscovered) ?? [];
  const traefikDismissed = useSnapshot((s) => s.traefikDismissed) ?? [];
  const patchData = usePatchData();
  const [, startTransition] = useTransition();
  const [showIgnored, setShowIgnored] = useState(false);
  if (traefikDiscovered.length === 0 && traefikDismissed.length === 0) return null;

  // Change the list at once; if the action fails, the next poll puts it right.
  const ignore = (host: string) => {
    const h = host.toLowerCase();
    patchData((snap) => ({
      ...snap,
      traefikDiscovered: snap.traefikDiscovered.filter((r) => !r.hosts.some((x) => x.toLowerCase() === h)),
      traefikDismissed: [...new Set([...(snap.traefikDismissed ?? []), h])],
    }));
    startTransition(async () => {
      try { await dismissTraefikHost(host); }
      catch { /* the next poll reconciles */ }
    });
  };
  const restore = (host: string) => {
    patchData((snap) => ({ ...snap, traefikDismissed: (snap.traefikDismissed ?? []).filter((x) => x !== host) }));
    startTransition(async () => {
      try { await restoreTraefikHost(host); }
      catch { /* the next poll reconciles */ }
    });
  };
  const ignored = traefikDismissed.length;

  return (
    <section className="admin-svc-part" aria-labelledby="admin-svc-found">
      <h2 id="admin-svc-found">Not in Aerie yet</h2>
      <p>{traefikDiscovered.length > 0 ? "Traefik serves these addresses too." : "Traefik serves no other addresses."}</p>
      {traefikDiscovered.length > 0 && (
        <ul className="admin-svc-hosts">
          {traefikDiscovered.map((r) => (
            <li key={r.router}>
              <span>{r.hosts[0]}</span>
              <button data-changes type="button" className="btn btn-secondary admin-svc-btn" aria-label={`Ignore ${r.hosts[0]}`} onClick={() => ignore(r.hosts[0])}>
                Ignore
              </button>
              <Link href={foundServicePath(r)} className="btn btn-secondary admin-svc-btn" aria-label={`Add ${r.hosts[0]}`}>
                <span aria-hidden="true"><Icon name="add" size={16} /></span> Add
              </Link>
            </li>
          ))}
        </ul>
      )}
      {ignored > 0 && (
        <>
          <button type="button" className="admin-svc-more" aria-expanded={showIgnored} onClick={() => setShowIgnored(!showIgnored)}>
            {ignored} ignored {ignored === 1 ? "address" : "addresses"}
          </button>
          {showIgnored && (
            <ul className="admin-svc-hosts">
              {traefikDismissed.map((host) => (
                <li key={host}>
                  <span>{host}</span>
                  <button data-changes type="button" className="btn btn-secondary admin-svc-btn" aria-label={`Bring back ${host}`} onClick={() => restore(host)}>
                    Bring back
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
