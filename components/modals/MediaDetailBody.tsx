"use client";
// ============================================================
// AERIE — shared media-detail body
// One presentational body for every media-detail surface (Coming Soon modal,
// and a look at a title),
// so poster size, meta row, badges, genre chips and overview stay consistent.
// Section order: serviceLinks bar → poster + details → release rows →
// overview → children (optional, e.g. quality selector / available qualities).
// Pure presentational: callers pass a normalized shape + optional slots
// (serviceLinks/badges/releaseRows/children/footer); no upstream/data concerns here.
// ============================================================
import React from "react";
import type { MediaKind } from "@/lib/types";
import { Icon, Chip, PosterTile } from "@/components/primitives";

export interface MediaDetailBodyProps {
  title: string;
  kind: MediaKind;
  art?: string;
  /** Backend "open in" links bar (Overseerr / Radarr / Sonarr), rendered at the very top. */
  serviceLinks?: React.ReactNode;
  /** Render the title inside the body. Off when the title already lives in the ModalShell header (Coming Soon). */
  showTitle?: boolean;
  /** Ordered meta parts joined with " · " after the kind icon, e.g. ["Movie","2024","166 min"]. */
  meta: string[];
  /** Critic/star rating (0–10); rendered amber after the meta when > 0. */
  rating?: number;
  /** Episode label for series, e.g. "S02E05 · Title". */
  ep?: string;
  /** Status pills / studio etc., rendered below the meta row. */
  badges?: React.ReactNode;
  /** Genre names — capped at 5, rendered as <Chip>. */
  genres?: string[];
  /** Synopsis paragraph. */
  overview?: string;
  /** Fallback copy when there's no overview. Omit to render nothing. */
  emptyOverview?: string;
  /** Extra rows under the poster block, full width (e.g. release-date rows). */
  releaseRows?: React.ReactNode;
  /** Section-4 content under the overview (e.g. quality selector / available qualities). */
  children?: React.ReactNode;
}

export function MediaDetailBody({
  title,
  kind,
  art,
  serviceLinks,
  showTitle = false,
  meta,
  rating,
  ep,
  badges,
  genres,
  overview,
  emptyOverview,
  releaseRows,
  children,
}: MediaDetailBodyProps) {
  const isSeries = kind === "series";

  const metaRow = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        marginTop: showTitle ? 3 : 0,
        fontFamily: "var(--font-mono)",
        fontSize: 11.5,
        color: "var(--on-surface-variant)",
        flexWrap: "wrap",
      }}
    >
      <Icon name={isSeries ? "live_tv" : "movie"} size={13} color="var(--on-surface-variant)" />
      {meta.join(" · ")}
      {rating != null && rating > 0 && (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "var(--amber)" }}>
          <Icon name="star" size={13} fill />
          {rating}
        </span>
      )}
    </div>
  );

  return (
    <>
      {serviceLinks && <div style={{ marginBottom: 16 }}>{serviceLinks}</div>}

      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <PosterTile title={title} kind={kind} cat="request" w={120} art={art} />
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          {showTitle && (
            <h3 style={{ margin: 0, fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 18, color: "var(--on-surface)", lineHeight: 1.15 }}>
              {title}
            </h3>
          )}
          {metaRow}

          {ep && <div style={{ marginTop: 7, fontSize: 12.5, fontWeight: 600, color: "var(--on-surface)" }}>{ep}</div>}

          {badges && <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 9, flexWrap: "wrap" }}>{badges}</div>}

          {genres && genres.length > 0 && (
            <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
              {genres.slice(0, 5).map((g) => (
                <Chip key={g}>{g}</Chip>
              ))}
            </div>
          )}
        </div>
      </div>

      {releaseRows}

      {overview ? (
        <p style={{ fontSize: 13, color: "var(--on-surface-variant)", marginTop: 16, lineHeight: 1.55 }}>{overview}</p>
      ) : emptyOverview ? (
        <p style={{ fontSize: 12.5, color: "var(--on-surface-variant)", marginTop: 16, fontStyle: "italic" }}>{emptyOverview}</p>
      ) : null}

      {children}
    </>
  );
}
