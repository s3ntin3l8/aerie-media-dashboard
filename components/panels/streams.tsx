"use client";
// ============================================================
// AERIE — the Now Playing widget. The full page is components/views/Streams.tsx.
// Moved verbatim out of components/panels.tsx; shared shell/util
// symbols (PanelShell, Empty, SeeAll, fmtTime, useTick) still live
// in panels.tsx and are imported back here (one-way; no cycle).
// ============================================================
import React from "react";
import type { Role, Service, SelectMediaHint } from "@/lib/types";
import { atLeast } from "@/lib/auth/sections";
import { useData } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import {
  Icon,
  Equalizer,
  ProgressBar,
  PosterTile,
  Avatar,
  catColor,
  TRUNCATE,
  listDivider,
} from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { useStreamProgress } from "@/components/hooks/useStreamProgress";
import { PanelShell, Empty, SeeAll, fmtTime } from "@/components/panels";
import { isAlias, sourceFromAlias } from "@/lib/sourceAlias";

// ── NOW PLAYING ───────────────────────────────────────────

// Inner row extracted so the hook can be called once per stream item.

function StreamRow({ s, i, big, showPerson, allServices, users, onSelect }: { s: import("@/lib/types").NowPlaying; i: number; big?: boolean; showPerson: boolean; allServices: Service[]; users: import("@/lib/types").User[]; onSelect?: (h: SelectMediaHint) => void }) {
  const { cur, pct } = useStreamProgress(s);
  const svc = allServices.find((x) => x.id === s.src);
  const c = catColor("stream");
  // `s.user` is the media server's display name; only the account match says who it is.
  const u = users.find((x) => x.id === s.portalUser);
  const accent = sourceFromAlias(s.src) === "plex" ? "var(--originator-third-party)" : "var(--primary)";
  // "0" bitrate / "—" codec mean the source doesn't report them (e.g. Audiobookshelf):
  // show only what's real, falling back to the audio codec for audio-only sessions.
  const rateCodec = [s.bitrate !== "0" ? `${s.bitrate} Mbps` : null, s.codec !== "—" ? s.codec : s.audioCodec].filter(Boolean).join(" · ");
  // Opening a title looks it up in the library (resolveDiscoverItem).
  const mayOpen = atLeast(usePortal().levels, "library", "read");
  const canOpen = mayOpen && !!onSelect && (s.kind === "movie" || s.kind === "series");
  return (
    <div
      onClick={canOpen ? () => onSelect!({ kind: s.kind, tmdbId: s.tmdbId, grandparentRatingKey: s.grandparentRatingKey }) : undefined}
      style={{ position: "relative", display: "flex", gap: 13, padding: big ? "15px 16px" : "12px 16px", borderTop: listDivider(i, 50), cursor: canOpen ? "pointer" : "default" }}
    >
      <span style={{ position: "absolute", left: 0, top: 10, bottom: 10, width: 3, borderRadius: 9999, background: accent }} />
      {/* audio covers (ABS books, albums) are square; video posters 2:3 */}
      <PosterTile title={s.title} kind={s.kind} cat="stream" w={big ? 50 : 42} ratio={s.kind === "track" ? 1 : 1.5} art={s.art} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 2 }}>
          <span style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: big ? 15 : 13.5, color: "var(--on-surface)", ...TRUNCATE }}>
            {s.title}
          </span>
          {s.paused ? <Icon name="pause_circle" size={14} color="var(--on-surface-variant)" /> : s.kind === "track" ? <Equalizer color={c} h={11} /> : null}
        </div>
        <div style={{ fontSize: 11.5, color: "var(--on-surface-variant)", marginBottom: 8, ...TRUNCATE }}>
          {s.ep || (s.kind === "movie" ? s.year : "")}
          {s.ep || s.year ? " · " : ""}
          {s.device}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7 }}>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)", minWidth: 38 }}>{fmtTime(cur)}</span>
          <div style={{ flex: 1 }}>
            <ProgressBar pct={pct} color={accent} />
          </div>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)", minWidth: 38, textAlign: "right" }}>{fmtTime(s.dur * 60)}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {showPerson && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Avatar name={u ? u.name : s.user} src={s.userAvatar ?? u?.avatar} size={16} color={accent} />
              <span style={{ fontSize: 11, fontWeight: 600, color: "var(--on-surface)" }}>{u ? u.name : s.user}</span>
            </span>
          )}
          {s.res !== "—" && (
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, padding: "1px 6px", borderRadius: 4, background: "color-mix(in srgb, var(--on-surface-variant) 12%, transparent)", color: "var(--on-surface-variant)" }}>{s.res}</span>
          )}
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 10,
              padding: "1px 6px",
              borderRadius: 4,
              fontWeight: 700,
              background: `color-mix(in srgb, ${s.play === "transcode" ? "var(--amber)" : "var(--originator-own)"} 14%, transparent)`,
              color: s.play === "transcode" ? "var(--amber)" : "var(--originator-own)",
            }}
          >
            {s.play === "transcode" ? `TRANSCODE${s.hwTranscode != null ? (s.hwTranscode ? " · HW" : " · SW") : ""}` : "DIRECT"}
          </span>
          {rateCodec && (
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)" }}>
              {rateCodec}
            </span>
          )}
          <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10.5, color: "var(--on-surface-variant)" }}>
            {s.location && (
              <span title={s.relayed ? "Relayed" : s.location.toUpperCase()} style={{ display: "inline-flex" }}>
                <Icon name={s.relayed ? "vpn_lock" : s.local || s.location === "lan" ? "lan" : "public"} size={12} color="var(--on-surface-variant)" />
              </span>
            )}
            {svc ? <ServiceLogo service={svc} size={14} radius={3} /> : <Icon name="play_circle" size={12} color={catColor("stream")} />}
            {svc?.name ?? (isAlias(s.src) ? "" : s.src)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function NowPlayingPanel({ big, onAll, fill, source, onSelect }: { role: Role; big?: boolean; onAll?: () => void; fill?: boolean; source?: string; onSelect?: (h: SelectMediaHint) => void }) {
  const { nowPlaying, services: allServices, users } = useData();
  const { user, levels } = usePortal();
  const everyone = atLeast(levels, "streams", "read");
  // Per-widget source pick: filter by the media server tag (src) when set; Auto = all.
  const sourced = source ? nowPlaying.filter((s) => sourceFromAlias(s.src) === sourceFromAlias(source)) : nowPlaying;
  const visible = everyone ? sourced : sourced.filter((s) => s.portalUser === user.id);
  return (
    <PanelShell
      fill={fill}
      title={everyone ? "Now Playing" : "Your Session"}
      icon="play_circle"
      accent="var(--primary)"
      live={visible.length > 0}
      count={everyone ? `${visible.length} active` : undefined}
      action={everyone && onAll ? <SeeAll onClick={onAll} /> : undefined}
    >
      {visible.length === 0 ? (
        <Empty art icon="play_disabled" line="Nothing playing" sub="Your active stream will appear here." />
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {visible.map((s, i) => (
            <StreamRow key={s.id} s={s} i={i} big={big} showPerson={everyone} allServices={allServices} users={users} onSelect={onSelect} />
          ))}
        </div>
      )}
    </PanelShell>
  );
}
