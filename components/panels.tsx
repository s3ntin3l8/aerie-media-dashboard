"use client";
// ============================================================
// AERIE — dashboard panels (committed defaults: spotlight central,
// stripe tiles, heartbeat status). Variant switchers from the
// design-time Tweaks panel were intentionally dropped.
// ============================================================
import { fmtDay } from "@/lib/days";
import { useHydrated } from "@/components/hooks/useHydrated";
import { useFeed } from "@/components/hooks/useFeed";
import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import type { Role, Service, ServiceStatus, DiscoverItem, RequestStatus, UpcomingItem, SelectMediaHint } from "@/lib/types";
import { useData, useRefresh } from "@/components/portal/DataProvider";
import { setQueueSource } from "@/app/(portal)/admin/actions";
import { usePortal } from "@/components/portal/PortalProvider";
import { useServiceFigures } from "@/components/hooks/useServiceFigures";
import { atLeast } from "@/lib/auth/sections";
import { useStacked, useNaturalHeight } from "@/components/portal/StackedContext";
import { resolveBySource } from "@/lib/widgets/capabilities";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { sourceFromAlias } from "@/lib/sourceAlias";
import { usePagination } from "@/components/hooks/usePagination";
import { fmtTime } from "@/lib/time";
import { fmtBytes } from "@/lib/format";
import {
  Icon,
  Pill,
  Eyebrow,
  StatusDot,
  Heartbeat,
  ProgressBar,
  PosterTile,
  Avatar,
  catColor,
  hoverGlow,
  TRUNCATE,
  listDivider,
} from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import {
  statusColor as _statusColor,
  statusWord as _statusWord,
  uptimeText as _uptimeText,
  REQ_TONE as _REQ_TONE,
  REQ_LABEL as _REQ_LABEL,
} from "@/lib/display";

type CSS = React.CSSProperties;

// shared ticking clock (epoch ms) for live progress
export function useTick(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Compact "time ago" for an ISO timestamp (e.g. "3h ago", "2d ago"). */
export function timeAgo(iso: string | undefined): string | null {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  const sec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

export { fmtTime };

function PageControls({
  page,
  totalPages,
  setPage,
}: {
  page: number;
  totalPages: number;
  setPage: (p: number) => void;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      <button
        onClick={() => setPage(page - 1)}
        disabled={page === 0}
        style={{
          background: "none",
          border: "none",
          padding: "2px 3px",
          cursor: page === 0 ? "default" : "pointer",
          color: page === 0 ? "var(--on-surface-variant)" : "var(--primary)",
          opacity: page === 0 ? 0.35 : 1,
          display: "flex",
          alignItems: "center",
        }}
      >
        <Icon name="chevron_left" size={14} />
      </button>
      <span
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: 10,
          color: "var(--on-surface-variant)",
          minWidth: 28,
          textAlign: "center",
        }}
      >
        {page + 1} / {totalPages}
      </span>
      <button
        onClick={() => setPage(page + 1)}
        disabled={page >= totalPages - 1}
        style={{
          background: "none",
          border: "none",
          padding: "2px 3px",
          cursor: page >= totalPages - 1 ? "default" : "pointer",
          color: page >= totalPages - 1 ? "var(--on-surface-variant)" : "var(--primary)",
          opacity: page >= totalPages - 1 ? 0.35 : 1,
          display: "flex",
          alignItems: "center",
        }}
      >
        <Icon name="chevron_right" size={14} />
      </button>
    </div>
  );
}

/** The title of the PanelShell a widget renders in, so nested scroll regions can be named after it. */
const PanelTitleContext = createContext("Scrollable list");

export function PanelShell({
  title,
  icon,
  accent = "var(--on-surface-variant)",
  count,
  action,
  children,
  style,
  bodyStyle,
  live,
  fill,
}: {
  title: string;
  icon?: string;
  accent?: string;
  count?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
  style?: CSS;
  bodyStyle?: CSS;
  live?: boolean;
  /** When true, fill the parent's height (for grid tiles) and scroll the body internally. */
  fill?: boolean;
}) {
  // On the single-column mobile stack, tighten the header chrome (padding/title/icon) so the
  // desktop-tuned figures don't read oversized on a phone. `fill` (fill the grid tile's fixed
  // height + scroll the body internally) is a desktop concept — on the stack a tile has no fixed
  // height, so we render at natural content height instead (the page scrolls, not each widget).
  const stacked = useStacked();
  const natural = useNaturalHeight();
  const fillBox = fill && !natural;
  // A scrolling body needs a tab stop (and a name) so keyboard users can scroll it, but only when it
  // actually overflows: otherwise every tile would add a pointless stop.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = bodyRef.current;
    if (!fillBox || !el) return;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight);
    measure(); // content can change without the box resizing, so re-check after every render
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  });
  return (
    <section
      style={{
        display: "flex",
        flexDirection: "column",
        background: "var(--surface-container-lowest)",
        border: "1px solid var(--outline-variant)",
        borderRadius: "var(--radius-xl)",
        boxShadow: "var(--shadow-sm)",
        overflow: "hidden",
        height: fillBox ? "100%" : undefined,
        ...style,
      }}
    >
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: stacked ? "8px 12px 7px" : "9px 16px 8px",
          borderBottom: "1px solid color-mix(in srgb, var(--outline-variant) 60%, transparent)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: stacked ? 8 : 9, minWidth: 0 }}>
          {icon && <Icon name={icon} size={stacked ? 15 : 16} color={accent} />}
          <h2 style={{ fontFamily: "var(--font-headline)", fontSize: stacked ? 11.5 : 12.5, fontWeight: 700, letterSpacing: stacked ? "0.11em" : "0.13em", textTransform: "uppercase", color: "var(--on-surface)", whiteSpace: "nowrap" }}>
            {title}
          </h2>
          {live && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "var(--font-mono)", fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", color: "var(--error)" }}>
              <StatusDot status="up" size={6} />
              LIVE
            </span>
          )}
          {count != null && <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--on-surface-variant)" }}>{count}</span>}
        </div>
        {action}
      </header>
      <div
        ref={bodyRef}
        className={fillBox ? "custom-scrollbar" : undefined}
        {...(fillBox && overflows ? { tabIndex: 0, role: "region", "aria-label": title } : {})}
        style={{ flex: 1, ...(fillBox ? { minHeight: 0, overflowY: "auto" } : {}), ...bodyStyle }}
      >
        <PanelTitleContext.Provider value={title}>{children}</PanelTitleContext.Provider>
      </div>
    </section>
  );
}

// `art` opts a list widget that is *idle-empty* (no data yet, but normally shows rows) into a
// richer, card-filling placeholder: vertically centred, with the icon set in a tinted badge so a
// short empty state doesn't read as a bare sliver in a tall desktop tile. "Needs setup / not
// connected" empties keep the plain (art-less) variant so the two stay visually distinct. The
// badge is built from CSS tokens, so it inverts correctly in dark mode for free.
export function Empty({ icon, line, sub, art }: { icon: string; line: string; sub?: string; art?: boolean }) {
  if (art) {
    return (
      <div style={{ display: "flex", flex: 1, height: "100%", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, padding: "24px 16px", textAlign: "center" }}>
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: "var(--radius-full)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "color-mix(in srgb, var(--surface-container-high) 70%, transparent)",
            boxShadow: "inset 0 0 0 1px var(--outline-variant)",
          }}
        >
          <Icon name={icon} size={30} color="color-mix(in srgb, var(--on-surface-variant) 65%, transparent)" />
        </div>
        <div style={{ fontWeight: 600, fontSize: 13, color: "var(--on-surface)" }}>{line}</div>
        {sub && <div style={{ fontSize: 11.5, color: "var(--on-surface-variant)", maxWidth: 220 }}>{sub}</div>}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, padding: "32px 16px", textAlign: "center" }}>
      <Icon name={icon} size={28} color="color-mix(in srgb, var(--on-surface-variant) 55%, transparent)" />
      <div style={{ fontWeight: 600, fontSize: 13, color: "var(--on-surface)" }}>{line}</div>
      {sub && <div style={{ fontSize: 11.5, color: "var(--on-surface-variant)", maxWidth: 220 }}>{sub}</div>}
    </div>
  );
}

export const SeeAll = ({ onClick }: { onClick?: () => void }) => (
  <a onClick={onClick} style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 2, color: "var(--primary)", cursor: "pointer", fontWeight: 500 }}>
    see all <Icon name="arrow_right_alt" size={14} />
  </a>
);

/** Hint for opening a library item's detail modal (Now Playing / Recently Added). */
// ── SERVICE TILES (stripe) ─────────────────────────────────
export function ServiceTiles({ onOpen, onAll, services, fill, serviceIds }: { onOpen?: (s: Service) => void; onAll?: () => void; services?: Service[]; fill?: boolean; serviceIds?: string }) {
  const visibleServices = useVisibleServices("launcher");
  // Allow an explicit `services` prop override (e.g. admin panel passes a pre-filtered list).
  let list = services ?? visibleServices;
  if (serviceIds && serviceIds.length > 0) {
    // serviceIds is an ordered list of visible ids — filter to those, then honor that order.
    const order = serviceIds.split(",").filter(Boolean);
    const pos = new Map(order.map((id, i) => [id, i]));
    list = list.filter((s) => pos.has(s.id)).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
  }

  const figures = useServiceFigures();

  const Tile = ({ s }: { s: Service }) => {
    const c = catColor(s.cat);
    return (
      <a
        onClick={() => onOpen?.(s)}
        title={s.note}
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          padding: 14,
          borderRadius: 12,
          cursor: "pointer",
          textDecoration: "none",
          background: "var(--surface-container-lowest)",
          border: "1px solid var(--outline-variant)",
          transition: "border-color .18s, transform .1s, box-shadow .18s",
          overflow: "hidden",
        }}
        {...hoverGlow(c)}
      >
        <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 3, background: c }} />
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
          <ServiceLogo service={s} size={36} radius={9} />
          <Icon name={s.embeddable ? "open_in_full" : "open_in_new"} size={14} color="var(--on-surface-variant)" />
        </div>
        <div>
          <div style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 13.5, color: "var(--on-surface)" }}>{s.name}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 3 }}>
            <StatusDot status={s.status} size={6} />
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)" }}>
              {figures && s.status === "up" ? `${s.uptime.toFixed(2)}%` : s.status === "unknown" ? "no data" : statusWord(s.status).toLowerCase()}
            </span>
            {figures && <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)", marginLeft: "auto" }}>{s.ms}ms</span>}
          </div>
        </div>
      </a>
    );
  };

  return (
    <PanelShell fill={fill} title="Services" icon="apps" count={`${list.length}`} action={onAll ? <SeeAll onClick={onAll} /> : undefined} bodyStyle={fill ? undefined : { padding: 14 }}>
      {list.length === 0 ? (
        <Empty icon="apps" line="No services yet" sub="Add services in Admin to launch them here." />
      ) : fill ? (
        <FlowGrid items={list} itemW={150} itemH={118} gap={11} padX={14} padY={14} stretch render={(s) => <Tile key={s.id} s={s} />} />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 11 }}>
          {list.map((s) => (
            <Tile key={s.id} s={s} />
          ))}
        </div>
      )}
    </PanelShell>
  );
}

// ── CENTRAL SERVICES SPOTLIGHT ─────────────────────────────
// Re-export from lib/display (source of truth) for backward compat.
export const statusColor = _statusColor;
export const statusWord = _statusWord;
export const uptimeText = _uptimeText;

function HeartbeatStrip({ beats, h = 24 }: { beats: number[]; h?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: h, width: "100%" }}>
      {beats.map((b, i) => {
        const st: ServiceStatus = b === 0 ? "down" : b === 0.5 ? "degraded" : b < 0 ? "unknown" : "up";
        return (
          <span
            key={i}
            title={st === "unknown" ? "no data" : st}
            style={{ flex: 1, minWidth: 0, height: b < 0 ? "30%" : b === 0.5 ? "62%" : "100%", minHeight: 5, background: statusColor(st), opacity: b < 0 ? 0.4 : b === 0 ? 0.92 : 0.8, borderRadius: 1.5 }}
          />
        );
      })}
    </div>
  );
}

function StatusBadge({ status }: { status: ServiceStatus }) {
  const c = statusColor(status);
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 9px",
        borderRadius: 9999,
        background: `color-mix(in srgb, ${c} 13%, transparent)`,
        border: `1px solid color-mix(in srgb, ${c} 30%, transparent)`,
        whiteSpace: "nowrap",
      }}
    >
      <StatusDot status={status} size={6} />
      <span style={{ fontFamily: "var(--font-body)", fontSize: 9.5, fontWeight: 800, letterSpacing: "0.11em", color: c }}>{statusWord(status)}</span>
    </span>
  );
}

function CentralCard({ s, onOpen }: { s: Service; onOpen?: (s: Service) => void }) {
  const c = catColor(s.cat);
  const sc = statusColor(s.status);
  const figures = useServiceFigures();
  const measured = figures && s.status !== "unknown";
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        padding: "18px 18px 16px",
        overflow: "hidden",
        background: "var(--surface-container-lowest)",
        border: "1px solid var(--outline-variant)",
        borderRadius: "var(--radius-xl)",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 3, background: sc }} />
      <div style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 16 }}>
        <ServiceLogo service={s} size={40} radius={11} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 7, rowGap: 2 }}>
            <span style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 16, color: "var(--on-surface)" }}>{s.name}</span>
            <span style={{ whiteSpace: "nowrap", fontFamily: "var(--font-body)", fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: c, padding: "1px 6px", borderRadius: 4, background: `color-mix(in srgb, ${c} 12%, transparent)` }}>
              {s.centralLabel}
            </span>
          </div>
          <a
            href={`https://${s.host}`}
            target="_blank"
            rel="noopener noreferrer"
            title={`Open https://${s.host} in a new tab`}
            style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)", textDecoration: "none", ...TRUNCATE, display: "block", cursor: "pointer" }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = "var(--primary)";
              e.currentTarget.style.textDecoration = "underline";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = "var(--on-surface-variant)";
              e.currentTarget.style.textDecoration = "none";
            }}
          >
            {s.host}
          </a>
        </div>
        <StatusBadge status={s.status} />
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", gap: 18, marginBottom: 14 }}>
        <div>
          <div style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 34, lineHeight: 1, letterSpacing: "-0.02em", color: "var(--on-surface)", fontVariantNumeric: "tabular-nums" }}>
            {!measured ? (
              "—"
            ) : (
              <>
                {s.uptime.toFixed(2)}
                <span style={{ fontSize: 18, color: "var(--on-surface-variant)", marginLeft: 1 }}>%</span>
              </>
            )}
          </div>
          <Eyebrow style={{ marginTop: 6 }}>30-day uptime</Eyebrow>
        </div>
        <div style={{ width: 1, alignSelf: "stretch", background: "var(--outline-variant)", margin: "3px 0" }} />
        <div>
          <div style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 22, lineHeight: 1, letterSpacing: "-0.01em", color: "var(--on-surface)", fontVariantNumeric: "tabular-nums" }}>
            {!measured ? (
              "—"
            ) : (
              <>
                {s.ms}
                <span style={{ fontSize: 13, color: "var(--on-surface-variant)", marginLeft: 1 }}>ms</span>
              </>
            )}
          </div>
          <Eyebrow style={{ marginTop: 6 }}>Response</Eyebrow>
        </div>
      </div>

      {figures && <HeartbeatStrip beats={s.beats} h={24} />}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
        <span suppressHydrationWarning style={{ fontSize: 10.5, color: "var(--on-surface-variant)" }}>
          {figures && <>{s.lastIncidentAt ? `Last incident ${timeAgo(s.lastIncidentAt)}` : "Last 30 days"} · v{String(s.version).replace(/^v/i, "")}</>}
        </span>
        {s.embeddable ? (
          <a onClick={() => onOpen?.(s)} style={{ fontSize: 11.5, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 3, color: "var(--primary)", cursor: "pointer" }}>
            Open <Icon name="arrow_right_alt" size={14} />
          </a>
        ) : (
          <a href={`https://${s.host}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11.5, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 3, color: "var(--primary)", cursor: "pointer", textDecoration: "none" }}>
            Launch <Icon name="open_in_new" size={14} />
          </a>
        )}
      </div>
    </div>
  );
}

export function CentralServices({ onOpen, onAll, fill }: { onOpen?: (s: Service) => void; onAll?: () => void; fill?: boolean }) {
  const visible = useVisibleServices("bare");
  const { levels } = usePortal();
  const health = atLeast(levels, "system", "read");
  const stacked = useStacked();
  const natural = useNaturalHeight();
  const list = visible.filter((s) => s.central);
  // In the modular grid (fill) a tile is absolutely positioned, so returning null
  // would leave an empty hole — render a graceful empty card instead.
  if (list.length === 0)
    return fill ? (
      <PanelShell fill title="Central Services" icon="verified" accent="var(--originator-own)">
        <Empty icon="verified" line="No central services" sub="Mark core services as “central” to feature them here." />
      </PanelShell>
    ) : null;
  const down = list.filter((s) => s.status === "down");
  const deg = list.filter((s) => s.status === "degraded");
  const unknown = list.filter((s) => s.status === "unknown");
  const allGood = down.length === 0 && deg.length === 0 && unknown.length === 0;
  const headline = allGood
    ? "All core services are up — stream away."
    : down.length
      ? `${down.map((s) => s.name).join(", ")} ${down.length > 1 ? "are" : "is"} down — streaming affected.`
      : deg.length
        ? `${deg.map((s) => s.name).join(", ")} degraded — playback may be slow.`
        : health
          ? "Health unknown — connect Gatus to monitor uptime."
          : "Service health isn’t shown for your account.";
  const hc = allGood ? "var(--originator-own)" : down.length ? "var(--error)" : deg.length ? "var(--amber)" : "var(--on-surface-variant)";

  // On the mobile stack the tile has no fixed height, so don't fill/scroll internally — render
  // at natural height (single column below) and let the page scroll.
  const fillBox = fill && !natural;
  return (
    <div style={fillBox ? { height: "100%", display: "flex", flexDirection: "column" } : undefined}>
      <div style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 13 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 30, height: 30, borderRadius: 9, background: `color-mix(in srgb, ${hc} 13%, transparent)`, flexShrink: 0 }}>
          <Icon name={allGood ? "verified" : down.length || deg.length ? "warning" : "help"} size={18} color={hc} fill={allGood} />
        </div>
        <div style={{ minWidth: 0 }}>
          <Eyebrow color="var(--primary)" style={{ marginBottom: 2 }}>
            Central services
          </Eyebrow>
          <div style={{ fontFamily: "var(--font-headline)", fontWeight: 700, fontSize: 15.5, letterSpacing: "-0.01em", color: "var(--on-surface)" }}>{headline}</div>
        </div>
        {onAll && (
          <a onClick={onAll} style={{ marginLeft: "auto", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 2, color: "var(--primary)", cursor: "pointer", fontWeight: 500, whiteSpace: "nowrap" }}>
            all status <Icon name="arrow_right_alt" size={14} />
          </a>
        )}
      </div>
      <div
        className={fillBox ? "custom-scrollbar" : undefined}
        style={{ display: "grid", gridTemplateColumns: stacked ? "1fr" : "repeat(auto-fit, minmax(248px, 1fr))", gap: stacked ? 10 : 14, ...(fillBox ? { flex: 1, minHeight: 0, overflowY: "auto" } : {}) }}
      >
        {list.map((s) => (
          <CentralCard key={s.id} s={s} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}

// ── STATUS (heartbeat) ─────────────────────────────────────
export function StatusPanel({ onAll, fill }: { onAll?: () => void; fill?: boolean }) {
  const list = useVisibleServices("status");
  const figures = useServiceFigures();
  const health = atLeast(usePortal().levels, "system", "read");
  const up = list.filter((s) => s.status === "up").length;
  const deg = list.filter((s) => s.status === "degraded").length;
  const down = list.filter((s) => s.status === "down").length;
  const unknown = list.filter((s) => s.status === "unknown").length;

  return (
    <PanelShell
      fill={fill}
      title="System Status"
      icon="favorite"
      accent="var(--originator-own)"
      action={onAll ? <SeeAll onClick={onAll} /> : undefined}
      count={health ? (
        <span style={{ display: "inline-flex", gap: 8 }}>
          <span style={{ color: "var(--originator-own)" }}>{up} up</span>
          {deg > 0 && <span style={{ color: "var(--amber)" }}>{deg} degraded</span>}
          {down > 0 && <span style={{ color: "var(--error)" }}>{down} down</span>}
          {unknown > 0 && <span style={{ color: "var(--on-surface-variant)" }}>{unknown} no data</span>}
        </span>
      ) : undefined}
    >
      {list.length === 0 ? (
        <Empty icon="favorite_border" line="No services" sub="Add services in Admin." />
      ) : (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {list.map((s, i) => (
          <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 11, padding: "9px 16px", borderTop: listDivider(i) }}>
            <StatusDot status={s.status} size={7} />
            <div style={{ minWidth: 0, flex: "0 0 96px" }}>
              <div style={{ fontWeight: 600, fontSize: 12.5, color: "var(--on-surface)", ...TRUNCATE }}>{s.name}</div>
            </div>
            <div style={{ flex: 1, minWidth: 0, display: "flex", justifyContent: "center", overflow: "hidden" }}>
              {figures && <Heartbeat beats={s.beats.slice(-18)} h={18} barW={3} gap={1.5} />}
            </div>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 600, color: s.status === "down" ? "var(--error)" : s.status === "degraded" ? "var(--amber)" : "var(--on-surface-variant)", minWidth: 48, textAlign: "right" }}>
              {figures ? uptimeText(s) : s.status === "unknown" ? "—" : statusWord(s.status).toLowerCase()}
            </span>
          </div>
        ))}
      </div>
      )}
    </PanelShell>
  );
}

// ── MY REQUESTS (compact) ──────────────────────────────────
// Re-export from lib/display (source of truth) for backward compat.
export const REQ_TONE = _REQ_TONE;
export const REQ_LABEL = _REQ_LABEL;

export function MyRequestsPanel({ onAll, onAct, fill, limit, view, dense, title }: { role: Role; onAll?: () => void; onAct?: (id: string, action: "approve" | "decline") => void; fill?: boolean; limit?: number; view?: string; dense?: boolean; title?: string }) {
  const { users, requests } = useData();
  const { user, levels } = usePortal();
  const everyone = atLeast(levels, "approvals", "read");
  const canApprove = atLeast(levels, "approvals", "write");
  const me = users.find((u) => u.id === user.id) ?? users[0];
  const mine = requests.filter((r) => r.portalUser === user.id);
  const queue = requests.filter((r) => r.status === "pending");
  const adminMode = view === "mine" ? false : everyone;
  const items = (adminMode ? queue : mine).slice(0, limit ?? 5);
  const rowPadding = dense ? "6px 16px" : "10px 16px";
  const defaultTitle = adminMode ? "Approval Queue" : "My Requests";
  return (
    <PanelShell
      fill={fill}
      title={title && title.length > 0 ? title : defaultTitle}
      icon={adminMode ? "inbox" : "bookmark_added"}
      accent="var(--originator-court)"
      count={adminMode ? `${queue.length} pending` : undefined}
      action={onAll ? <SeeAll onClick={onAll} /> : undefined}
    >
      {!adminMode && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 16px", borderBottom: "1px solid color-mix(in srgb, var(--outline-variant) 50%, transparent)" }}>
          <Eyebrow>Quota</Eyebrow>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3 }}>
            {me?.movieQuota && <ProgressBar pct={me.movieQuota.limit ? Math.min(100, (me.movieQuota.used / me.movieQuota.limit) * 100) : 0} color={me.movieQuota.restricted ? "var(--amber)" : "var(--originator-court)"} h={4} />}
            {me?.tvQuota && <ProgressBar pct={me.tvQuota.limit ? Math.min(100, (me.tvQuota.used / me.tvQuota.limit) * 100) : 0} color={me.tvQuota.restricted ? "var(--amber)" : "var(--originator-court)"} h={4} />}
          </div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--on-surface-variant)", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 1 }}>
            {me?.movieQuota && <span>{me.movieQuota.used}/{me.movieQuota.limit ?? "∞"}</span>}
            {me?.tvQuota && <span>{me.tvQuota.used}/{me.tvQuota.limit ?? "∞"}</span>}
          </div>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {items.map((r, i) => {
          const u = users.find((x) => x.id === r.portalUser);
          return (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 11, padding: rowPadding, borderTop: listDivider(i) }}>
              <PosterTile title={r.title} kind={r.kind} cat="request" w={32} art={r.art} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 12.5, color: "var(--on-surface)", ...TRUNCATE }}>
                  {r.title} <span style={{ fontWeight: 400, color: "var(--on-surface-variant)", fontFamily: "var(--font-mono)", fontSize: 11 }}>{r.year}</span>
                </div>
                <div style={{ fontSize: 10.5, color: "var(--on-surface-variant)" }}>
                  {adminMode ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Avatar name={u?.name ?? r.requesterName} src={u?.avatar ?? r.requesterAvatar} size={13} color="var(--originator-court)" />
                      {u?.name ?? r.requesterName} · {r.requested}
                    </span>
                  ) : (
                    r.eta || `Requested ${r.requested}`
                  )}
                </div>
              </div>
              {adminMode && canApprove && onAct ? (
                <div style={{ display: "flex", gap: 5 }}>
                  <button className="btn btn-tonal" style={{ color: "var(--originator-own)", background: "color-mix(in srgb, var(--originator-own) 12%, transparent)" }} onClick={() => onAct(r.id, "approve")}>
                    Approve
                  </button>
                  <button className="btn btn-tonal" style={{ color: "var(--error)", background: "color-mix(in srgb, var(--error) 10%, transparent)" }} onClick={() => onAct(r.id, "decline")}>
                    Decline
                  </button>
                </div>
              ) : (
                <Pill tone={REQ_TONE[r.status]}>{REQ_LABEL[r.status]}</Pill>
              )}
            </div>
          );
        })}
      </div>
    </PanelShell>
  );
}

// ── LIBRARY STAT STRIP ─────────────────────────────────────
export function LibraryStats({ fill, visibleIds, source }: { fill?: boolean; visibleIds?: string; source?: string } = {}) {
  const { libraryAll } = useData();
  const natural = useNaturalHeight();
  const resolved = resolveBySource(libraryAll ?? [], source, ["tautulli", "jellyfin"]);
  const visible = visibleIds
    ? (() => { const s = new Set(visibleIds.split(",").filter(Boolean)); return resolved.filter(l => s.has(l.id)); })()
    : resolved;
  if (visible.length === 0)
    return fill ? (
      <PanelShell fill title="Library Stats" icon="video_library" accent="var(--primary)">
        <Empty icon="video_library" line="No library stats" sub="Connect Tautulli or Jellyfin to show movie, show and music counts." />
      </PanelShell>
    ) : null;
  return (
    // On the mobile stack don't pin to the tile's (now minimum) height — let the stat cards
    // size to content so the second row can't overflow and overlap the next widget.
    <div className="aerie-lib-grid" style={fill && !natural ? { height: "100%", gridAutoRows: "1fr" } : undefined}>
      {visible.map((l) => (
        <div key={`${l.source ?? ""}:${l.id}`} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "14px 16px", borderRadius: 14, background: "var(--surface-container-lowest)", border: "1px solid var(--outline-variant)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Eyebrow>{l.label}</Eyebrow>
            <Icon name={l.icon} size={15} color="var(--primary)" />
          </div>
          <div style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 26, letterSpacing: "-0.02em", color: "var(--on-surface)", lineHeight: 1 }}>{l.count}</div>
          <div style={{ fontSize: 10.5, color: "var(--on-surface-variant)" }}>{l.delta}</div>
        </div>
      ))}
    </div>
  );
}

// Measures an element and reports how many fixed-height rows fit inside it.
// Drives the adaptive page size of list panels (Queue, Recently Downloaded).
function useFitRows(rowH: number, fallback = 6) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setH(el.clientHeight);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const rows = h > 0 ? Math.max(1, Math.floor(h / rowH)) : fallback;
  return [ref, rows] as const;
}

// THE dashboard rule for item collections in a grid tile (fill): measure the box
// and lay items out ROW-MAJOR (reading left-to-right) — row 1 fills the whole
// width first, then wraps to a second/third row ONLY when the tile is tall
// enough for another row. When it isn't, cap the rows at what fits and scroll
// HORIZONTALLY, with the scrollbar pinned to the box bottom.
// `stretch` makes items share the row width evenly (service tiles) instead of
// keeping a fixed width (posters).
function FlowGrid<T>({
  items,
  itemW,
  itemH,
  gap = 12,
  padX = 16,
  padY = 12,
  stretch = false,
  render,
}: {
  items: T[];
  itemW: number;
  itemH: number;
  gap?: number;
  padX?: number;
  padY?: number;
  stretch?: boolean;
  render: (item: T, index: number) => React.ReactNode;
}) {
  const natural = useNaturalHeight();
  const label = useContext(PanelTitleContext);
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Mobile single column: the tile has no fixed height, so the measure-and-cap-rows /
  // horizontal-scroll logic below doesn't apply. Show every item in a natural-height
  // wrapping grid (auto-fill so posters/tiles pack from itemW upward) and let the page scroll.
  if (natural) {
    return (
      <div style={{ padding: `${padY}px ${padX}px`, display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${itemW}px, 1fr))`, gap, alignItems: "start" }}>
        {items.map((item, i) => render(item, i))}
      </div>
    );
  }

  const T_ = items.length;
  const innerW = box.w > 0 ? box.w - padX * 2 : 0;
  const innerH = box.h > 0 ? box.h - padY * 2 : 0;
  const colsFit = Math.max(1, Math.floor((innerW + gap) / (itemW + gap)));
  const rowsFit = Math.max(1, Math.floor((innerH + gap) / (itemH + gap)));
  let rows: number; // how many rows to render
  let perRow: number; // items per row
  let scrolls: boolean; // horizontal overflow mode
  if (innerW <= 0 || innerH <= 0) {
    rows = 1;
    perRow = T_;
    scrolls = true;
  } else if (Math.ceil(T_ / colsFit) <= rowsFit) {
    // Everything fits: fill each row to the full width, wrap downward.
    perRow = colsFit;
    rows = Math.max(1, Math.ceil(T_ / perRow));
    scrolls = false;
  } else {
    // Not enough vertical room for all the rows: cap at what fits, scroll sideways.
    rows = rowsFit;
    perRow = Math.ceil(T_ / rows);
    scrolls = true;
  }
  const chunks: T[][] = [];
  for (let r = 0; r < rows; r++) {
    const slice = items.slice(r * perRow, (r + 1) * perRow);
    if (slice.length) chunks.push(slice);
  }

  return (
    <div
      ref={ref}
      className="custom-scrollbar"
      {...(scrolls ? { tabIndex: 0, role: "region", "aria-label": label } : {})}
      style={{ height: "100%", boxSizing: "border-box", padding: `${padY}px ${padX}px`, overflowX: "auto", overflowY: "hidden", display: "flex", flexDirection: "column", gap }}
    >
      {chunks.map((row, r) =>
        stretch && !scrolls ? (
          // Stretchy items (service tiles): share the row width evenly.
          <div key={r} style={{ display: "grid", gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))`, gap, flex: 1, minHeight: itemH, alignItems: "start" }}>
            {row.map((item, j) => render(item, r * perRow + j))}
          </div>
        ) : (
          <div key={r} style={{ display: "flex", gap, flex: 1, minHeight: itemH, alignItems: "flex-start" }}>
            {stretch
              ? row.map((item, j) => (
                  <div key={r * perRow + j} style={{ flex: `0 0 ${itemW}px`, minWidth: 0 }}>
                    {render(item, r * perRow + j)}
                  </div>
                ))
              : row.map((item, j) => render(item, r * perRow + j))}
          </div>
        ),
      )}
    </div>
  );
}

// Legacy single-row horizontal poster strip (non-grid contexts).
function PosterStrip({ children }: { children: React.ReactNode }) {
  return (
    <div className="custom-scrollbar" style={{ display: "flex", gap: 12, padding: 16, overflowX: "auto" }}>
      {children}
    </div>
  );
}

// ── RECENTLY ADDED ─────────────────────────────────────────
export function RecentlyAdded({ fill, limit, mediaKind, title, source, onSelect }: { fill?: boolean; limit?: number; mediaKind?: string; title?: string; source?: string; onSelect?: (h: SelectMediaHint) => void } = {}) {
  const { recentAll } = useData();
  const recent = resolveBySource(recentAll ?? [], source, ["tautulli", "jellyfin"]);
  const filtered = mediaKind && mediaKind.length > 0 ? recent.filter((r) => r.kind === mediaKind) : recent;
  const displayItems = limit != null ? filtered.slice(0, limit) : filtered;
  return (
    <PanelShell fill={fill} title={title && title.length > 0 ? title : "Recently Added"} icon="new_releases" accent="var(--primary)">
      {displayItems.length === 0 ? (
        <Empty art icon="new_releases" line="Nothing added yet" sub="Recently added media will appear here." />
      ) : (
        (() => {
          const renderItem = (r: (typeof displayItems)[number]) => {
            const canOpen = !!onSelect && (r.kind === "movie" || r.kind === "series");
            return (
            <div
              key={`${r.source ?? ""}:${r.id}`}
              onClick={canOpen ? () => onSelect!({ kind: r.kind, tmdbId: r.tmdbId, grandparentRatingKey: r.grandparentRatingKey }) : undefined}
              style={{ width: 76, flexShrink: 0, cursor: canOpen ? "pointer" : "default" }}
            >
              <PosterTile title={r.title} kind={r.kind} cat={r.cat} w={76} art={r.art} showTitle>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)" }}>{r.year}</div>
              </PosterTile>
            </div>
            );
          };
          return fill ? <FlowGrid items={displayItems} itemW={76} itemH={150} render={renderItem} /> : <PosterStrip>{displayItems.map(renderItem)}</PosterStrip>;
        })()
      )}
    </PanelShell>
  );
}

// ── DOWNLOAD QUEUE (admin) ─────────────────────────────────
/** Segmented queue-source toggle, shown when ≥2 sources are configured. */
function QueueSourceToggle({
  current,
  arrConfigured,
  nzbgetConfigured,
  qbittorrentConfigured,
}: {
  current: "arr" | "nzbget" | "qbittorrent";
  arrConfigured: boolean;
  nzbgetConfigured: boolean;
  qbittorrentConfigured: boolean;
}) {
  const refresh = useRefresh();
  const [pending, startTransition] = useTransition();
  const pick = (src: "arr" | "nzbget" | "qbittorrent") => {
    if (src === current || pending) return;
    startTransition(async () => {
      await setQueueSource(src);
      refresh();
    });
  };
  const opts: { id: "arr" | "nzbget" | "qbittorrent"; label: string }[] = [
    ...(arrConfigured ? [{ id: "arr" as const, label: "Arr" }] : []),
    ...(nzbgetConfigured ? [{ id: "nzbget" as const, label: "NZBGet" }] : []),
    ...(qbittorrentConfigured ? [{ id: "qbittorrent" as const, label: "qBit" }] : []),
  ];
  return (
    <div style={{ display: "inline-flex", borderRadius: 6, border: "1px solid var(--outline-variant)", overflow: "hidden", opacity: pending ? 0.5 : 1 }}>
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => pick(o.id)}
          disabled={pending}
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            padding: "3px 9px",
            border: "none",
            cursor: o.id === current ? "default" : "pointer",
            background: o.id === current ? "var(--primary)" : "var(--surface-container)",
            color: o.id === current ? "var(--on-primary)" : "var(--on-surface-variant)",
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Queue and history rows: the icon of the source, hidden (aliased) ones too. */
function sourceIcon(tag: string): string {
  const icons: Record<string, string> = { radarr: "movie", nzbget: "download", listenarr: "headphones", qbittorrent: "downloading" };
  return icons[sourceFromAlias(tag)] ?? "live_tv";
}

export function QueuePanel({ fill, limit, dense, title }: { fill?: boolean; limit?: number; dense?: boolean; title?: string } = {}) {
  const { queue, queueSource, arrQueueConfigured, nzbgetConfigured, nzbgetStatus, qbittorrentConfigured, qbittorrent } = useData();
  const natural = useNaturalHeight();
  const { role } = usePortal();
  // In a grid tile, show as many rows as fit the height (no scrolling); the rest
  // is reachable via the ‹ › pager.
  const [fitRef, fitRows] = useFitRows(dense ? 53 : 61);
  const pageSize = limit ?? (fill ? fitRows : 10);
  const { page, totalPages, slice, setPage } = usePagination(queue, pageSize);
  const rowPadding = dense ? "7px 16px" : "11px 16px";
  const configuredCount = [arrQueueConfigured, nzbgetConfigured, qbittorrentConfigured].filter(Boolean).length;
  // Switching the source is an admin setting.
  const showToggle = role === "admin" && configuredCount >= 2;
  // NZBGet's rate is server-wide; qBittorrent's per-item speeds sum up via the global transfer endpoint.
  // Both get a header summary line; Arr shows a plain count.
  const count = queueSource === "nzbget" && nzbgetStatus
    ? nzbgetStatus.paused
      ? `${queue.length} active · paused`
      : nzbgetStatus.standby
        ? `${queue.length} active · idle`
        : `${queue.length} active · ${fmtBytes(nzbgetStatus.downloadRate)}/s · ${fmtBytes(nzbgetStatus.remainingMB * 1_048_576)} left`
    : queueSource === "qbittorrent" && qbittorrent
      ? `${queue.length} active · ↓${fmtBytes(qbittorrent.dlSpeed)}/s · ↑${fmtBytes(qbittorrent.upSpeed)}/s`
      : `${queue.length} active`;
  return (
    <PanelShell
      fill={fill}
      title={title && title.length > 0 ? title : "Download Queue"}
      icon="downloading"
      accent="var(--originator-third-party)"
      count={count}
      action={showToggle || totalPages > 1 ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {showToggle && <QueueSourceToggle current={queueSource} arrConfigured={arrQueueConfigured} nzbgetConfigured={nzbgetConfigured} qbittorrentConfigured={qbittorrentConfigured} />}
          {totalPages > 1 && <PageControls page={page} totalPages={totalPages} setPage={setPage} />}
        </div>
      ) : undefined}
    >
      <div ref={fitRef} style={{ display: "flex", flexDirection: "column", ...(fill && !natural ? { height: "100%", overflow: "hidden" } : {}) }}>
        {queue.length === 0 && <Empty art icon="downloading" line="No active downloads" sub="Grabbed and importing items appear here." />}
        {slice.map((q, i) => (
          <div key={q.id} style={{ padding: rowPadding, borderTop: listDivider(i) }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7 }}>
              <Icon name={sourceIcon(q.svc)} size={14} color="var(--originator-third-party)" />
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--on-surface)", flex: 1, ...TRUNCATE }}>{q.title}</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)" }}>{q.speed}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <ProgressBar pct={q.pct} color="var(--originator-third-party)" h={5} />
              </div>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, fontWeight: 600, color: "var(--on-surface)" }}>{q.pct}%</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)" }}>{q.eta}</span>
            </div>
          </div>
        ))}
      </div>
    </PanelShell>
  );
}

// ── STORAGE (per-mount disk usage) ─────────────────────────
export function StoragePanel({ fill, limit, title }: { fill?: boolean; limit?: number; title?: string } = {}) {
  const { storage } = useData();
  const heading = title && title.length > 0 ? title : "Storage";
  if (storage.length === 0)
    return fill ? (
      <PanelShell fill title={heading} icon="hard_drive" accent="var(--amber)">
        <Empty icon="hard_drive" line="No storage data" sub="Add Sonarr or Radarr to show disk usage per mount." />
      </PanelShell>
    ) : null;
  const shown = limit != null ? storage.slice(0, limit) : storage;
  return (
    <PanelShell fill={fill} title={heading} icon="hard_drive" accent="var(--amber)" count={`${storage.length} ${storage.length === 1 ? "mount" : "mounts"}`}>
      <div style={{ display: "flex", flexDirection: "column" }}>
        {shown.map((m, i) => {
          const used = m.totalBytes - m.freeBytes;
          const pct = m.totalBytes > 0 ? (used / m.totalBytes) * 100 : 0;
          const color = pct >= 90 ? "var(--error)" : pct >= 75 ? "var(--amber)" : "var(--originator-own)";
          return (
            <div key={m.path} style={{ padding: "11px 16px", borderTop: listDivider(i) }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7 }}>
                <Icon name="folder" size={14} color="var(--on-surface-variant)" />
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--on-surface)", flex: 1, ...TRUNCATE }}>{m.label}</span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)" }}>{fmtBytes(m.freeBytes)} free</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <ProgressBar pct={pct} color={color} h={5} />
                </div>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, fontWeight: 600, color }}>{Math.round(pct)}%</span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)" }}>{fmtBytes(m.totalBytes)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </PanelShell>
  );
}

// ── COMING SOON (upcoming *arr calendar) ───────────────────
export function UpcomingPanel({ fill, limit, window: windowDays, title, onSelect }: { fill?: boolean; limit?: number; window?: number; title?: string; onSelect?: (item: UpcomingItem) => void } = {}) {
  const { upcoming } = useData();
  const now = useTick(60000); // update cutoff every minute
  // The server's day and timezone are not the browser's: label days only once it is the browser.
  const local = useHydrated();
  const cutoff = windowDays != null ? new Date(now + windowDays * 86400000) : null;
  const windowFiltered = cutoff != null
    ? upcoming.filter((u) => new Date(u.when) <= cutoff)
    : upcoming;
  const sliceCap = limit ?? 20;
  const countDisplay = windowFiltered.length > sliceCap
    ? `${sliceCap} of ${windowFiltered.length}`
    : windowFiltered.length > 0 ? `${windowFiltered.length}` : undefined;
  return (
    <PanelShell fill={fill} title={title && title.length > 0 ? title : "Coming Soon"} icon="event_upcoming" accent="var(--originator-court)" count={countDisplay}>
      {windowFiltered.length === 0 ? (
        <Empty art icon="event_upcoming" line="Nothing upcoming" sub="Upcoming episodes and releases will appear here." />
      ) : (
        (() => {
          const list = windowFiltered.slice(0, sliceCap);
          const renderItem = (u: (typeof list)[number]) => (
            <div
              key={u.id}
              style={{ width: 76, flexShrink: 0, cursor: onSelect ? "pointer" : "default" }}
              onClick={() => onSelect?.(u)}
              title={u.title}
            >
              <PosterTile title={u.title} kind={u.kind} cat="request" w={76} art={u.art} showTitle>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)", ...TRUNCATE }} title={u.ep || ""}>
                  {fmtDay(u.when, { calendar: u.kind === "movie", local })}{u.ep ? ` · ${u.ep}` : ""}
                </div>
              </PosterTile>
            </div>
          );
          return fill ? <FlowGrid items={list} itemW={76} itemH={150} render={renderItem} /> : <PosterStrip>{list.map(renderItem)}</PosterStrip>;
        })()
      )}
    </PanelShell>
  );
}

// ── LEADERBOARD (Tautulli weekly home stats) ───────────────
export function LeaderboardPanel({ fill, limit, title }: { fill?: boolean; limit?: number; title?: string } = {}) {
  const { topStats } = useData();
  if (!topStats || (topStats.users.length === 0 && topStats.media.length === 0))
    return fill ? (
      <PanelShell fill title={title && title.length > 0 ? title : "Most Active · 7d"} icon="leaderboard" accent="var(--originator-own)">
        <Empty art icon="leaderboard" line="No activity yet" sub="Most-active users and titles appear once Tautulli reports plays." />
      </PanelShell>
    ) : null;
  const displayUsers = limit != null ? topStats.users.slice(0, limit) : topStats.users;
  const maxUser = Math.max(1, ...displayUsers.map((u) => u.plays));
  return (
    <PanelShell fill={fill} title={title && title.length > 0 ? title : "Most Active · 7d"} icon="leaderboard" accent="var(--originator-own)">
      <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 16, paddingBottom: topStats.media.length > 0 ? 0 : 16, height: fill ? "100%" : undefined, boxSizing: "border-box" }}>
        {displayUsers.length > 0 && (
          <div style={{ flexShrink: 0 }}>
            <Eyebrow style={{ marginBottom: 8 }}>Top viewers</Eyebrow>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {displayUsers.map((u) => (
                <div key={u.name} style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <Avatar name={u.name} src={u.avatar} size={20} color="var(--originator-own)" />
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--on-surface)", flex: "0 0 110px", ...TRUNCATE }}>{u.name}</span>
                  <div style={{ flex: 1 }}>
                    <ProgressBar pct={(u.plays / maxUser) * 100} color="var(--originator-own)" h={5} />
                  </div>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)", minWidth: 48, textAlign: "right" }}>{u.plays} plays</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {topStats.media.length > 0 &&
          (() => {
            const renderItem = (m: (typeof topStats.media)[number], i: number) => (
              <div key={`${m.title}-${i}`} style={{ width: 76, flexShrink: 0 }}>
                <PosterTile title={m.title} kind="movie" cat="stream" w={76} art={m.art} showTitle>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)" }}>{m.plays} plays</div>
                </PosterTile>
              </div>
            );
            return (
              <div style={fill ? { flex: 1, minHeight: 158, display: "flex", flexDirection: "column" } : undefined}>
                <Eyebrow style={{ marginBottom: 8 }}>Top media</Eyebrow>
                {fill ? (
                  <div style={{ flex: 1, minHeight: 0 }}>
                    <FlowGrid items={topStats.media} itemW={76} itemH={150} gap={10} padX={0} padY={0} render={renderItem} />
                  </div>
                ) : (
                  <div className="custom-scrollbar" style={{ display: "flex", gap: 10, overflowX: "auto", alignItems: "flex-start", paddingLeft: 16, paddingRight: 16, paddingBottom: 16, marginLeft: -16, marginRight: -16 }}>
                    {topStats.media.map(renderItem)}
                  </div>
                )}
              </div>
            );
          })()}
      </div>
    </PanelShell>
  );
}

// ── RECENTLY DOWNLOADED (*arr history) ─────────────────────
export function DownloadsPanel({ fill, limit, dense, title }: { fill?: boolean; limit?: number; dense?: boolean; title?: string } = {}) {
  const { downloads } = useData();
  const natural = useNaturalHeight();
  // In a grid tile, show as many rows as fit the height; the rest pages via ‹ ›.
  const [fitRef, fitRows] = useFitRows(dense ? 28 : 36);
  const pageSize = limit ?? (fill ? fitRows : 10);
  const { page, totalPages, slice, setPage } = usePagination(downloads, pageSize);
  const rowPadding = dense ? "5px 16px" : "9px 16px";
  if (downloads.length === 0)
    return fill ? (
      <PanelShell fill title={title && title.length > 0 ? title : "Recently Downloaded"} icon="download_done" accent="var(--originator-third-party)">
        <Empty art icon="download_done" line="No recent downloads" sub="Grabbed and imported items from Sonarr / Radarr appear here." />
      </PanelShell>
    ) : null;
  return (
    <PanelShell
      fill={fill}
      title={title && title.length > 0 ? title : "Recently Downloaded"}
      icon="download_done"
      accent="var(--originator-third-party)"
      count={`${downloads.length}`}
      action={totalPages > 1 ? <PageControls page={page} totalPages={totalPages} setPage={setPage} /> : undefined}
    >
      <div ref={fitRef} style={{ display: "flex", flexDirection: "column", ...(fill && !natural ? { height: "100%", overflow: "hidden" } : {}) }}>
        {slice.map((d, i) => (
          <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 9, padding: rowPadding, borderTop: listDivider(i) }}>
            <Icon name={sourceIcon(d.svc)} size={14} color="var(--originator-third-party)" />
            <span style={{ fontSize: 12, color: "var(--on-surface)", flex: 1, ...TRUNCATE }}>{d.title}</span>
            <Pill tone={d.event === "imported" ? "originator-own" : "on-surface-variant"}>{d.event}</Pill>
            <span suppressHydrationWarning style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)", minWidth: 52, textAlign: "right" }}>{timeAgo(d.when)}</span>
          </div>
        ))}
      </div>
    </PanelShell>
  );
}

// ── DISCOVER PANEL (trending / popular / upcoming from Overseerr) ──
export type DiscoverFeed = "trending" | "popularMovies" | "popularTv" | "upcomingMovies" | "watchlist";

export function DiscoverFeedPanel({
  feed,
  fill,
  limit,
  title,
  onRequest,
}: {
  feed: DiscoverFeed;
  fill?: boolean;
  limit?: number;
  title?: string;
  onRequest?: (item: DiscoverItem) => void;
}) {
  const { discover } = useData();
  // A watchlist is the signed-in person's own, read from its own route.
  const watchlist = useFeed<DiscoverItem>("/api/discover/watchlist", feed === "watchlist");
  const META: Record<DiscoverFeed, { icon: string; accent: string; defaultTitle: string; emptyLine: string }> = {
    trending:      { icon: "trending_up",   accent: "var(--originator-court)", defaultTitle: "Trending Now",      emptyLine: "No trending data yet" },
    popularMovies: { icon: "movie",          accent: "var(--originator-court)", defaultTitle: "Popular Movies",    emptyLine: "No popular movies yet" },
    popularTv:     { icon: "live_tv",        accent: "var(--originator-court)", defaultTitle: "Popular TV Shows",  emptyLine: "No popular shows yet" },
    upcomingMovies:{ icon: "event_upcoming", accent: "var(--originator-court)", defaultTitle: "Coming Soon",       emptyLine: "No upcoming releases" },
    watchlist:     { icon: "bookmarks",      accent: "var(--primary)",           defaultTitle: "Your Watchlist",    emptyLine: "Watchlist is empty" },
  };
  const m = META[feed];
  const items = feed === "watchlist" ? watchlist.items : (discover?.[feed] ?? []);
  return (
    <DiscoverPanel
      items={items}
      fill={fill}
      limit={limit}
      title={title && title.length > 0 ? title : m.defaultTitle}
      icon={m.icon}
      accent={m.accent}
      emptyLine={m.emptyLine}
      emptySub={feed === "watchlist" ? "Titles you add to your watchlist appear here." : undefined}
      onRequest={onRequest}
    />
  );
}


const DISCOVER_STATE_TONE: Partial<Record<RequestStatus, string>> = {
  available: "originator-own",
  approved: "originator-court",
  pending: "amber",
  processing: "primary",
};
const DISCOVER_STATE_LABEL: Partial<Record<RequestStatus, string>> = {
  available: "In library",
  approved: "Approved",
  pending: "Requested",
  processing: "Processing",
};

export function DiscoverPanel({
  items,
  fill,
  limit,
  title,
  icon,
  accent,
  emptyLine,
  emptySub = "Configure Overseerr to see this feed.",
  onRequest,
}: {
  emptySub?: string;
  items: DiscoverItem[];
  fill?: boolean;
  limit?: number;
  title: string;
  icon: string;
  accent: string;
  emptyLine: string;
  onRequest?: (item: DiscoverItem) => void;
}) {
  const displayItems = limit != null ? items.slice(0, limit) : items;
  return (
    <PanelShell fill={fill} title={title} icon={icon} accent={accent}>
      {displayItems.length === 0 ? (
        <Empty icon={icon} line={emptyLine} sub={emptySub} />
      ) : (
        (() => {
          const renderItem = (d: DiscoverItem) => {
            const requestable = !d.state || (d.state !== "available" && d.state !== "approved");
            const viewable = !!d.state && !requestable;
            const tone = d.state ? DISCOVER_STATE_TONE[d.state] : undefined;
            const label = d.state ? DISCOVER_STATE_LABEL[d.state] : undefined;
            return (
              <div
                key={d.id}
                style={{ width: 76, flexShrink: 0, cursor: onRequest ? "pointer" : "default" }}
                onClick={() => onRequest && onRequest(d)}
                title={d.title}
              >
                <div style={{ position: "relative" }}>
                  <PosterTile title={d.title} kind={d.kind} cat="request" w={76} art={d.art} showTitle>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)" }}>{d.year || ""}</div>
                    {tone && label && (
                      <Pill tone={tone} style={{ fontSize: 8.5, padding: "1px 5px", marginTop: 3, width: "100%", textAlign: "center", display: "block" }}>{label}</Pill>
                    )}
                  </PosterTile>
                  {onRequest && !d.state && (
                    <div style={{ position: "absolute", top: 3, right: 3, background: "color-mix(in srgb, var(--surface-container) 75%, transparent)", borderRadius: "50%", width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="add" size={15} color="var(--originator-court)" />
                    </div>
                  )}
                  {onRequest && viewable && (
                    <div style={{ position: "absolute", top: 3, right: 3, background: "color-mix(in srgb, var(--surface-container) 75%, transparent)", borderRadius: "50%", width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="info" size={14} color="var(--on-surface-variant)" />
                    </div>
                  )}
                </div>
              </div>
            );
          };
          return fill
            ? <FlowGrid items={displayItems} itemW={76} itemH={168} render={renderItem} />
            : <PosterStrip>{displayItems.map(renderItem)}</PosterStrip>;
        })()
      )}
    </PanelShell>
  );
}
