"use client";
// ============================================================
// AERIE — Admin · Services: server figures
// Which source (Prometheus / Beszel) fills the server's figures on
// System, and which server. The figures themselves are on System.
// ============================================================
import React, { useEffect, useRef, useTransition } from "react";
import { setMetricsSource } from "@/app/(portal)/admin/actions";
import { useData, useRefresh } from "@/components/portal/DataProvider";
import { BeszelSystemSelect, InstanceSelect } from "@/components/status/metricsControls";

const NAMES = { prometheus: "Prometheus", beszel: "Beszel" } as const;
type Source = keyof typeof NAMES;

function SourceSelect({ current, sources }: { current: Source; sources: Source[] }) {
  const refresh = useRefresh();
  const [pending, startTransition] = useTransition();
  return (
    <select
      data-changes
      className="input admin-svc-select"
      aria-label="Source of the server figures"
      value={current}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value as Source;
        startTransition(async () => {
          await setMetricsSource(next);
          refresh();
        });
      }}
    >
      {sources.map((s) => (
        <option key={s} value={s}>{NAMES[s]}</option>
      ))}
    </select>
  );
}

export function AdminMetrics() {
  const { metrics, metricsSource, prometheusConfigured, beszelConfigured, beszelSystemId } = useData();
  const configured = { prometheus: prometheusConfigured, beszel: beszelConfigured };
  const sources = (Object.keys(NAMES) as Source[]).filter((s) => configured[s]);
  const active: Source = metricsSource === "beszel" ? "beszel" : "prometheus";
  const part = useRef<HTMLElement>(null);
  // System links here ("Change in Settings"); the part is far down the page.
  useEffect(() => {
    if (window.location.hash === "#server-figures") part.current?.scrollIntoView?.();
  }, []);

  return (
    <section ref={part} id="server-figures" className="admin-svc-part" aria-labelledby="admin-svc-figures">
      <h2 id="admin-svc-figures">Server figures</h2>
      {sources.length === 0 ? (
        <p>Where System reads processor, memory and disks. Add Prometheus or Beszel as a service to choose it here.</p>
      ) : (
        <>
          <p>Where System reads processor, memory and disks.</p>
          <div className="admin-svc-choices">
            <SourceSelect current={active} sources={sources.includes(active) ? sources : [active, ...sources]} />
            {active === "beszel" ? (
              <BeszelSystemSelect current={beszelSystemId} className="input admin-svc-select" />
            ) : (
              <InstanceSelect current={metrics?.instance ?? null} className="input admin-svc-select" allLabel="All servers" />
            )}
          </div>
          {!configured[active] && <p>{NAMES[active]} isn’t set up.</p>}
        </>
      )}
    </section>
  );
}
