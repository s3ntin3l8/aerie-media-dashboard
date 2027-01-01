"use client";
// ============================================================
// AERIE — the services on System: a table on desktop, a list on a
// phone, the ones with problems first. Choosing one shows its details
// (in the table, or as a sheet).
// ============================================================
import React, { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Heartbeat, Icon } from "@/components/primitives";
import { Unfold } from "@/components/Unfold";
import { useDialogFocus } from "@/components/portal/AllApps";
import { ServiceDetails } from "@/components/views/system/ServiceDetails";
import { CAT, CAT_ORDER } from "@/lib/categories";
import { isDown, isMonitored, type Problem } from "@/lib/systemProblems";
import type { Service } from "@/lib/types";

interface State {
  word: string;
  icon: string;
  tone: "ok" | "warn" | "bad" | "unknown";
}

export function serviceState(s: Service): State {
  if (isDown(s.beats)) return { word: "Not responding", icon: "error", tone: "bad" };
  if (!isMonitored(s)) return { word: "Not monitored", icon: "help", tone: "unknown" };
  if (s.status === "down") return { word: "Last check failed", icon: "warning", tone: "warn" };
  if (s.status === "degraded") return { word: "Unsteady", icon: "warning", tone: "warn" };
  return { word: "Running", icon: "check", tone: "ok" };
}

/** Rounded down, so 99.96 never reads as a clean 100. */
export const percent = (v: number) => `${Math.floor(v * 10) / 10}%`;

const uptime24h = (s: Service) => (isMonitored(s) && s.uptime24h != null ? percent(s.uptime24h) : "–");
const response = (s: Service) => (isMonitored(s) && !isDown(s.beats) ? `${s.ms} ms` : "–");

export function sortServices(services: Service[], problems: Problem[]): Service[] {
  const flagged = new Set(problems.map((p) => p.serviceId));
  const rank = (s: Service) => {
    const tone = serviceState(s).tone;
    return tone === "bad" ? 0 : tone === "warn" ? 1 : flagged.has(s.id) ? 2 : 3;
  };
  return [...services].sort((a, b) => rank(a) - rank(b) || CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat));
}

/** Averages over the monitored services only: an unmonitored one has no figures. */
function averages(services: Service[]): string | null {
  const monitored = services.filter(isMonitored);
  if (monitored.length === 0) return null;
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const day = monitored.flatMap((s) => (s.uptime24h == null ? [] : [s.uptime24h]));
  return [
    day.length > 0 ? `24 hours ${percent(mean(day))}` : null,
    `30 days ${percent(mean(monitored.map((s) => s.uptime)))}`,
    `response ${Math.round(mean(monitored.map((s) => s.ms)))} ms`,
  ].filter(Boolean).join(" · ");
}

function StateWord({ s }: { s: Service }) {
  const state = serviceState(s);
  return (
    <span className="aerie-system-state" data-tone={state.tone}>
      <span aria-hidden="true"><Icon name={state.icon} size={16} /></span>
      {state.word}
    </span>
  );
}

const checks = (s: Service) => {
  const real = s.beats.filter((b) => b >= 0);
  const failed = real.filter((b) => b === 0).length;
  return real.length === 0 ? "No checks yet" : `${failed} of the last ${real.length} checks failed`;
};

export function ServicesSection({ services, problems, phone, subline }: {
  services: Service[];
  problems: Problem[];
  phone: boolean;
  subline?: string;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const sorted = sortServices(services, problems);
  const shown = q ? sorted.filter((s) => s.name.toLowerCase().includes(q) || s.host.toLowerCase().includes(q)) : sorted;
  const open = shown.find((s) => s.id === selected);
  const toggle = (id: string) => setSelected(selected === id ? null : id);
  const summary = averages(services);

  return (
    <section className="aerie-system-services" aria-labelledby="system-services">
      <div className="aerie-system-section-head">
        <h2 id="system-services">Services</h2>
        {services.length > 0 && (
          <input
            type="search"
            className="input"
            aria-label="Filter services"
            placeholder="Filter services…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
      </div>
      {(subline || summary) && (
        <p className="aerie-system-note">{[subline, summary && `Average: ${summary}`].filter(Boolean).join(" · ")}</p>
      )}
      {services.length === 0 ? (
        <p className="aerie-system-empty">No services yet. Add them in Settings.</p>
      ) : shown.length === 0 ? (
        <p className="aerie-system-empty">No services match.</p>
      ) : phone ? (
        <ul className="aerie-system-list">
          {shown.map((s) => (
            <li key={s.id}>
              <button type="button" aria-haspopup="dialog" onClick={() => setSelected(s.id)}>
                <strong>{s.name}</strong>
                <StateWord s={s} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <table className="aerie-system-table">
          <thead>
            <tr>
              <th>Service</th>
              <th>Last 30 checks</th>
              <th>State</th>
              <th className="aerie-system-num">Response</th>
              <th className="aerie-system-num">24 hours</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <React.Fragment key={s.id}>
                <tr data-open={selected === s.id || undefined} onClick={() => toggle(s.id)}>
                  <td>
                    <button
                      type="button"
                      aria-expanded={selected === s.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(s.id);
                      }}
                    >
                      <strong>{s.name}</strong>
                      <span>{CAT[s.cat].label}</span>
                    </button>
                  </td>
                  <td className="aerie-system-beats">
                    <span role="img" aria-label={checks(s)}>
                      <Heartbeat beats={s.beats} h={26} gap={2} fluid />
                    </span>
                  </td>
                  <td><StateWord s={s} /></td>
                  <td className="aerie-system-num">{response(s)}</td>
                  <td className="aerie-system-num">{uptime24h(s)}</td>
                </tr>
                {selected === s.id && (
                  <tr className="aerie-system-detail-row">
                    <td colSpan={5}>
                      <Unfold><ServiceDetails s={s} /></Unfold>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      )}
      {phone && open && <ServiceSheet s={open} onClose={() => setSelected(null)} />}
    </section>
  );
}

function ServiceSheet({ s, onClose }: { s: Service; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  useDialogFocus(panelRef, onClose);
  return createPortal(
    <div className="aerie-status-scrim" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        className="aerie-status-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="aerie-shell-btn aerie-status-close" aria-label="Close" onClick={onClose}>
          <span aria-hidden="true"><Icon name="close" size={20} /></span>
        </button>
        <h2 id={headingId} className="aerie-status-headline">{s.name}</h2>
        <p className="aerie-status-detail">
          <StateWord s={s} />
        </p>
        {isMonitored(s) && (
          <div className="aerie-system-sheet-beats" role="img" aria-label={checks(s)}>
            <Heartbeat beats={s.beats} h={26} gap={2} fluid />
          </div>
        )}
        <ServiceDetails s={s} />
      </div>
    </div>,
    document.body,
  );
}
