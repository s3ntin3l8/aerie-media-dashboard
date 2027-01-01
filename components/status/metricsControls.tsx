"use client";
// ============================================================
// AERIE — Server figures: pickers and helpers
// The node / Beszel system pickers of Settings, and the uptime and
// age wording of System's server figures.
// ============================================================
import React, { useEffect, useState, useTransition } from "react";
import { useRefresh } from "@/components/portal/DataProvider";
import { setPrometheusInstance, setBeszelSystem } from "@/app/(portal)/admin/actions";

/** seconds → compact uptime ("12d 4h", "4h 12m", "12m"). */
export function fmtUptime(sec: number | null): string {
  if (sec == null) return "—";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** Live-age label for the latest metrics read ("live" within 5s, else "Ns ago"). */
export function useSecondsAgo(dep: unknown): string {
  const [lastSeen, setLastSeen] = useState(() => Date.now());
  const [ago, setAgo] = useState(0);
  useEffect(() => { setLastSeen(Date.now()); setAgo(0); }, [dep]);
  useEffect(() => {
    const t = setInterval(() => setAgo(Math.floor((Date.now() - lastSeen) / 1000)), 1000);
    return () => clearInterval(t);
  }, [lastSeen]);
  return ago < 5 ? "live" : `${ago}s ago`;
}

/** Prometheus node-instance picker. Renders nothing until instances are discovered. */
export function InstanceSelect({ current, className, allLabel = "All nodes" }: { current: string | null; className: string; allLabel?: string }) {
  const refresh = useRefresh();
  const [instances, setInstances] = useState<string[]>([]);
  const [value, setValue] = useState<string>(current ?? "");
  const [pending, startTransition] = useTransition();

  useEffect(() => { setValue(current ?? ""); }, [current]);

  useEffect(() => {
    fetch("/api/prometheus/instances", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: string[]) => setInstances(d))
      .catch(() => {});
  }, []);

  if (instances.length === 0) return null;

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    setValue(next);
    startTransition(async () => {
      await setPrometheusInstance(next === "" ? null : next);
      refresh();
    });
  }

  return (
    <select data-changes aria-label="Prometheus node" value={value} onChange={handleChange} disabled={pending} className={className} style={{ opacity: pending ? 0.5 : 1 }}>
      <option value="">{allLabel}</option>
      {instances.map((inst) => (
        <option key={inst} value={inst}>{inst}</option>
      ))}
    </select>
  );
}

/** Beszel system picker — option value = system id, label = system name. */
export function BeszelSystemSelect({ current, className }: { current: string | null; className: string }) {
  const refresh = useRefresh();
  const [systems, setSystems] = useState<{ id: string; name: string; status: string }[]>([]);
  const [value, setValue] = useState<string>(current ?? "");
  const [pending, startTransition] = useTransition();

  useEffect(() => { setValue(current ?? ""); }, [current]);

  useEffect(() => {
    fetch("/api/beszel/systems", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { id: string; name: string; status: string }[]) => setSystems(d))
      .catch(() => {});
  }, []);

  if (systems.length === 0) return null;
  // Reflect the effective selection: the persisted id, else the first system.
  const effective = value || systems[0]?.id || "";

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    setValue(next);
    startTransition(async () => {
      await setBeszelSystem(next || null);
      refresh();
    });
  }

  return (
    <select data-changes aria-label="Beszel system" value={effective} onChange={handleChange} disabled={pending} className={className} style={{ opacity: pending ? 0.5 : 1 }}>
      {systems.map((s) => (
        <option key={s.id} value={s.id}>{s.name}</option>
      ))}
    </select>
  );
}
