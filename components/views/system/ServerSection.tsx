"use client";
// ============================================================
// AERIE — the server's figures: processor, memory, disks, network
// From Prometheus or Beszel; admins choose which in Settings, and get a
// link there. Disks that only Radarr and Sonarr report are listed too.
// Someone who may not see the source reads the figures without its name.
// ============================================================
import React from "react";
import Link from "next/link";
import { Icon, ProgressBar, Sparkline } from "@/components/primitives";
import { useSnapshot, useSnapshotTime } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { DiskForecast } from "@/components/status/DiskForecast";
import { fmtUptime, useSecondsAgo } from "@/components/status/metricsControls";
import { fmtBytes, fmtPercent } from "@/lib/format";
import { DISK_CRITICAL_PCT, DISK_FULL_PCT, diskPct, type Disk } from "@/lib/systemProblems";

const diskColor = (pct: number) =>
  pct >= DISK_CRITICAL_PCT ? "var(--error)" : pct >= DISK_FULL_PCT ? "var(--warning)" : "var(--primary)";

const mbps = (bps: number | null) => (bps == null ? "—" : `${(bps / 1e6).toFixed(1)} Mbps`);

function Figure({ label, value, pct, color = "var(--primary)", note, history }: {
  label: string;
  value: string;
  pct?: number;
  color?: string;
  note?: React.ReactNode;
  history?: number[];
}) {
  return (
    <div className="aerie-system-figure">
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      {pct != null && <ProgressBar pct={pct} color={color} h={6} />}
      {history && history.length > 1 && <Sparkline data={history} w={260} h={28} color={color} strokeW={1.5} fluid />}
      {note && <small>{note}</small>}
    </div>
  );
}

function Disks({ disks }: { disks: Disk[] }) {
  return disks.map((d) => {
    const pct = diskPct(d);
    return (
      <Figure
        key={d.name}
        label={d.name}
        value={`${pct}%`}
        pct={pct}
        color={diskColor(pct)}
        note={
          <>
            {pct >= DISK_FULL_PCT && <span aria-hidden="true"><Icon name="warning" size={13} color={diskColor(pct)} /> </span>}
            {fmtBytes(d.usedBytes)} of {fmtBytes(d.totalBytes)} used
            <DiskForecast disk={d} />
          </>
        }
      />
    );
  });
}

/** How old the reading is, not the figures: an idle server reports the same ones again. It ticks, so it stands alone. */
function Age() {
  return <> · {useSecondsAgo(useSnapshotTime())}</>;
}

export function ServerSection({ disks }: { disks: Disk[] }) {
  const metrics = useSnapshot((s) => s.metrics);
  const metricsSource = useSnapshot((s) => s.metricsSource);
  const prometheusConfigured = useSnapshot((s) => s.prometheusConfigured);
  const beszelConfigured = useSnapshot((s) => s.beszelConfigured);
  const sourceShown = useSnapshot((s) => s.services.some((service) => service.id === metricsSource));
  const isAdmin = usePortal().role === "admin"; // choosing the source is an admin setting
  const settings = isAdmin && <Link href="/admin#server-figures" className="aerie-system-settings">Change in Settings</Link>;
  const beszel = metricsSource === "beszel";
  const named = isAdmin || sourceShown;
  const source = !named ? "Server figures" : beszel ? "Beszel" : "Prometheus";
  // Only an admin can do something about the source.
  const empty = !isAdmin
    ? "The server’s figures aren’t available right now."
    : beszel
      ? beszelConfigured
        ? "Beszel unreachable or no system data — check the credentials and that a system is reporting."
        : "Beszel not configured — add the service in Admin → Services with the API key set to email:password."
      : prometheusConfigured
        ? "Prometheus unreachable — check the service baseUrl in Admin → Services."
        : "Prometheus not configured — add the service and set a baseUrl in Admin → Services.";
  const load = metrics && [
    metrics.load5 != null ? `Load ${metrics.load5.toFixed(2)} over 5 minutes` : null,
    metrics.load15 != null ? `${metrics.load15.toFixed(2)} over 15` : null,
    metrics.sysLoad != null ? `${metrics.sysLoad.toFixed(2)} now` : null,
  ].filter(Boolean).join(" · ");

  return (
    <section className="aerie-system-server" aria-labelledby="system-server">
      <div className="aerie-system-section-head">
        <h2 id="system-server">Server</h2>
      </div>
      <div className="aerie-system-source">
        <span>
          {[source, metrics && named && (metrics.instance ?? "all nodes")].filter(Boolean).join(" · ")}
          {metrics && <Age />}
        </span>
        {settings}
      </div>
      {!metrics && (
        <p className="aerie-system-empty">
          {empty}
          {!prometheusConfigured && !beszelConfigured && <> {settings}</>}
        </p>
      )}
      {metrics && (
        <>
          <Figure label="Processor" value={metrics.cpuPct != null ? `${Math.round(metrics.cpuPct)}%` : "—"} pct={metrics.cpuPct ?? undefined} note={load || null} history={metrics.cpuHistory} />
          <Figure
            label="Memory"
            value={fmtBytes(metrics.memUsedBytes)}
            pct={metrics.memUsedBytes != null ? fmtPercent(metrics.memUsedBytes, metrics.memTotalBytes) : undefined}
            note={`of ${fmtBytes(metrics.memTotalBytes)}`}
            history={metrics.memHistory}
          />
          {metrics.swapTotalBytes != null && metrics.swapTotalBytes > 0 && (
            <Figure label="Swap" value={fmtBytes(metrics.swapUsedBytes)} note={`of ${fmtBytes(metrics.swapTotalBytes)}`} />
          )}
        </>
      )}
      <Disks disks={disks} />
      {metrics && (
        <>
          <div className="aerie-system-network">
            <Figure label="Upload" value={mbps(metrics.netOutBps)} history={metrics.netHistory} />
            <Figure label="Download" value={mbps(metrics.netInBps)} history={metrics.netInHistory} />
          </div>
          {metrics.uptimeSec != null && <Figure label="Up since the last start" value={fmtUptime(metrics.uptimeSec)} />}
        </>
      )}
    </section>
  );
}

/** The phone's three figures: processor, memory and the fullest disk. */
export function ServerGlance({ disks }: { disks: Disk[] }) {
  const metrics = useSnapshot((s) => s.metrics);
  const full = [...disks].sort((a, b) => diskPct(b) - diskPct(a))[0];
  const memory = metrics?.memUsedBytes != null && metrics.memTotalBytes ? fmtPercent(metrics.memUsedBytes, metrics.memTotalBytes) : null;
  const items = [
    metrics?.cpuPct != null && { label: "Processor", pct: Math.round(metrics.cpuPct), color: "var(--primary)" },
    memory != null && { label: "Memory", pct: memory, color: "var(--primary)" },
    full && { label: full.name, pct: diskPct(full), color: diskColor(diskPct(full)) },
  ].filter((i) => !!i);
  if (items.length === 0) return null;
  return (
    <div className="aerie-system-glance">
      {items.map((i) => (
        <Figure key={i.label} label={i.label} value={`${i.pct}%`} pct={i.pct} color={i.color} />
      ))}
      {/* A row of its own: a third of a phone is too narrow for the sentence. */}
      {full && <DiskForecast disk={full} />}
    </div>
  );
}
