"use client";
// ============================================================
// AERIE — one stream on Who's watching
// Person, title, device, progress and one sentence. On a phone the
// whole card opens the details (when the person may see them).
// ============================================================
import React from "react";
import Link from "next/link";
import { Avatar, Icon, PosterTile, ProgressBar } from "@/components/primitives";
import { TitleLink } from "@/components/title/TitleLink";
import { useStreamProgress } from "@/components/hooks/useStreamProgress";
import { playbackOf } from "@/lib/streams/playback";
import { fmtMbps } from "@/lib/streams/details";
import type { NowPlaying } from "@/lib/types";

const two = (n: number) => String(n).padStart(2, "0");

/** "S03E02" for an episode, "Movie, 2022" for a film, the chapter for an audiobook. */
export function kindText(s: NowPlaying): string {
  if (s.kind === "series") {
    if (s.season != null && s.episode != null) return `S${two(s.season)}E${two(s.episode)}`;
    return s.episode != null ? `E${two(s.episode)}` : (s.ep ?? "");
  }
  const year = s.airDate?.slice(0, 4) ?? s.year;
  if (s.kind === "movie") return year ? `Movie, ${year}` : "Movie";
  const chapter = s.chapter ? [`Chapter ${s.chapter.index} of ${s.chapter.count}`, s.chapter.title].filter(Boolean).join(": ") : "";
  return [s.ep, chapter, year].filter(Boolean).join(", ");
}

/** The title of a stream, linked to its page when it is a movie or series that has one. */
export function StreamTitle({ s }: { s: NowPlaying }) {
  return (
    <TitleLink kind={s.kind} tmdbId={s.tmdbId} tvdbId={s.tvdbId}>{s.title}</TitleLink>
  );
}

const atHome = (s: NowPlaying) => (s.local === true || s.location === "lan" ? "at home" : s.local === false || s.location ? "away" : "");

/** The device and "at home" or "away", as far as they are known. */
export const whereText = (s: NowPlaying) => [s.device === "—" ? "" : s.device, atHome(s)].filter(Boolean).join(", ");

function timeLeft(minutes: number): string {
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min left` : `${minutes} min left`;
}

export function personOf(s: NowPlaying, users: { id: string; name: string }[]): string {
  return users.find((u) => u.id === s.portalUser)?.name ?? s.user.split("@")[0];
}

/** Rating and genres: shown with the technical details only. */
export function aboutOf(s: NowPlaying): string {
  return [s.contentRating, s.genres?.slice(0, 3).join(", ")].filter(Boolean).join(" · ");
}

export function StreamHead({ s, person, about, heading: Heading = "h2", linked }: { s: NowPlaying; person: string; about?: boolean; heading?: "h1" | "h2"; /** the title opens its page; not inside a row that is a link itself */ linked?: boolean }) {
  const where = whereText(s);
  return (
    <div className="aerie-watch-who">
      <Heading className="aerie-watch-person">
        <Avatar name={person} src={s.userAvatar} size={24} />
        <span>{person}</span>
      </Heading>
      <p className="aerie-watch-title">
        {linked ? <StreamTitle s={s} /> : s.title} <span>{kindText(s)}</span>
      </p>
      {s.narrator && <p className="aerie-watch-where">Read by {s.narrator}</p>}
      {where && <p className="aerie-watch-where">{where}</p>}
      {about && aboutOf(s) && <p className="aerie-watch-where">{aboutOf(s)}</p>}
    </div>
  );
}

export function StreamProgressLine({ s, rate, note }: { s: NowPlaying; rate?: boolean; /** said after the time left */ note?: string }) {
  const { cur, pct } = useStreamProgress(s);
  const left = s.dur > 0 ? timeLeft(Math.max(1, Math.ceil((s.dur * 60 - cur) / 60))) : "";
  const mbps = rate ? fmtMbps(Number(s.bitrate)) : undefined;
  const state = [s.paused ? "Paused" : "", left, note].filter(Boolean).join(", ");
  if (!(s.dur > 0) && !state && !mbps) return null;
  return (
    <div className="aerie-watch-progress">
      {s.dur > 0 && (
        <div role="progressbar" aria-label={`${s.title}: progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, Math.max(0, pct)))}>
          <ProgressBar pct={pct} color="var(--primary)" h={5} />
        </div>
      )}
      {(state || mbps) && (
        <p>
          <span>{state}</span>
          {mbps && <span className="aerie-watch-rate-inline">{mbps} Mbps</span>}
        </p>
      )}
    </div>
  );
}

export function StreamSentence({ s }: { s: NowPlaying }) {
  const { converted, text } = playbackOf(s);
  return (
    <p className="aerie-watch-sentence" data-converted={converted || undefined}>
      <span aria-hidden="true"><Icon name={converted ? "info" : "check"} size={18} /></span>
      {text}
    </p>
  );
}

export function StreamItem({ s, person, href, about }: { s: NowPlaying; person: string; href?: string; about?: boolean }) {
  const rate = fmtMbps(Number(s.bitrate));
  const body = (
    <>
      <div className="aerie-watch-poster">
        <PosterTile title={s.title} kind={s.kind} cat="stream" w={92} ratio={s.kind === "track" ? 1 : 1.5} art={s.art} />
      </div>
      <StreamHead s={s} person={person} about={about} linked={!href} />
      <StreamProgressLine s={s} rate />
      <StreamSentence s={s} />
      {rate && <p className="aerie-watch-rate">{rate} Mbps</p>}
      {href && <span className="aerie-watch-chevron" aria-hidden="true"><Icon name="chevron_right" size={22} /></span>}
    </>
  );
  return href ? (
    <Link href={href} className="aerie-watch-row">
      {body}
    </Link>
  ) : (
    <div className="aerie-watch-row">{body}</div>
  );
}
