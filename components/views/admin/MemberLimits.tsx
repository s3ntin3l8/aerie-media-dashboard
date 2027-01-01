"use client";
// ============================================================
// AERIE — Admin · People: how much may a person ask for?
// The limit as text, its fields, and saving them in Overseerr.
// ============================================================
import React, { useCallback, useEffect, useRef, useState } from "react";
import { setUserOverseerrQuota } from "@/app/(portal)/admin/actions";
import { useRefresh, useSnapshot, useSnapshotTime } from "@/components/portal/DataProvider";
import { Toggle } from "@/components/modals/ModalShell";
import type { OverseerrQuotaSettings } from "@/lib/integrations/clients";
import type { User } from "@/lib/types";

/** What a switched-on limit starts with. */
const DEFAULT_LIMIT = 10;
const DEFAULT_DAYS = 7;

const settingsOf = (u: User): OverseerrQuotaSettings | null =>
  u.movieQuota && u.tvQuota
    ? { movieQuotaLimit: u.movieQuota.limit, movieQuotaDays: u.movieQuota.days, tvQuotaLimit: u.tvQuota.limit, tvQuotaDays: u.tvQuota.days }
    : null;

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const every = (days: number) => (days === 1 ? "every day" : `every ${days} days`);

/** The limit in words, as one or two lines. */
export function limitLines(s: OverseerrQuotaSettings): string[] {
  const { movieQuotaLimit: movies, movieQuotaDays, tvQuotaLimit: seasons, tvQuotaDays } = s;
  if (movies == null && seasons == null) return ["No limit"];
  if (movies != null && seasons != null) {
    if (movieQuotaDays === tvQuotaDays) return [`${count(movies, "movie")}, ${count(seasons, "season")}`, every(movieQuotaDays)];
    return [`${count(movies, "movie")} ${every(movieQuotaDays)}`, `${count(seasons, "season")} ${every(tvQuotaDays)}`];
  }
  return movies != null
    ? [`${count(movies, "movie")} ${every(movieQuotaDays)}`, "No limit on seasons"]
    : [`${count(seasons!, "season")} ${every(tvQuotaDays)}`, "No limit on movies"];
}

export interface Limits {
  /** What is shown for this person: a change still being saved, or what was last read. `null` if nothing was read. */
  of: (u: User) => OverseerrQuotaSettings | null;
  /** The person whose last change failed. */
  failed: string | null;
  save: (u: User, next: OverseerrQuotaSettings) => void;
}

export function useLimits(): Limits {
  const refresh = useRefresh();
  const users = useSnapshot((s) => s.users);
  // An equal list is the same object, so the time says that it was read again.
  const readAt = useSnapshotTime();
  const [changed, setChanged] = useState<Record<string, OverseerrQuotaSettings>>({});
  const [failed, setFailed] = useState<string | null>(null);
  // Per person: what Overseerr took last, what was read when the change began, and the writes in order.
  const book = useRef(new Map<string, { saved?: OverseerrQuotaSettings; read: string; latest: number; queue: Promise<void> }>());

  const drop = useCallback((id: string) => setChanged(({ [id]: _, ...rest }) => rest), []);

  // Once a newer read arrives it is the truth again.
  useEffect(() => {
    for (const u of users) {
      const entry = book.current.get(u.id);
      if (entry && entry.latest === 0 && JSON.stringify(settingsOf(u)) !== entry.read) {
        book.current.delete(u.id);
        drop(u.id);
      }
    }
  }, [users, readAt, drop]);

  const save = (u: User, next: OverseerrQuotaSettings) => {
    let entry = book.current.get(u.id);
    if (!entry) book.current.set(u.id, (entry = { read: JSON.stringify(settingsOf(u)), latest: 0, queue: Promise.resolve() }));
    const mine = ++entry.latest;
    const e = entry;
    setFailed(null);
    setChanged((c) => ({ ...c, [u.id]: next }));
    // One write after the other, so an older one can't land on top of a newer one.
    e.queue = e.queue.then(async () => {
      try {
        await setUserOverseerrQuota(u.id, next);
        e.saved = next;
        refresh();
      } catch {
        if (e.latest === mine) {
          const back = e.saved;
          if (back) setChanged((c) => ({ ...c, [u.id]: back }));
          else drop(u.id);
          setFailed(u.id);
        }
      }
      if (e.latest === mine) e.latest = 0;
    });
  };

  return { of: (u) => changed[u.id] ?? settingsOf(u), failed, save };
}

export function LimitSaveError({ limits, userId }: { limits: Limits; userId: string }) {
  if (limits.failed !== userId) return null;
  return (
    <p role="alert" className="perm-error member-error">
      The limit couldn&apos;t be saved, so it is back to what it was.
    </p>
  );
}

const text = (n: number | null) => (n == null ? "" : String(n));
/** A whole number of at least 1. */
const whole = (value: string) => Math.max(1, Math.floor(Number(value) || 1));

type Field = "movies" | "movieDays" | "seasons" | "tvDays";
type Draft = Partial<Record<Field, string>>;

/** The fields' text for a limit. */
const fieldsOf = (s: OverseerrQuotaSettings): Record<Field, string> => ({
  movies: text(s.movieQuotaLimit),
  movieDays: String(s.movieQuotaDays),
  seasons: text(s.tvQuotaLimit),
  tvDays: String(s.tvQuotaDays),
});

export function LimitFields({ u, limits }: { u: User; limits: Limits }) {
  const current = limits.of(u);
  // Only what was typed and not saved yet; every other field shows the limit as it stands.
  const [draft, setDraft] = useState<Draft>({});
  const typed = useRef<Draft>({});
  const edit = (next: Draft) => {
    typed.current = next;
    setDraft(next);
  };

  const commit = () => {
    if (!current || Object.keys(typed.current).length === 0) return;
    const form = { ...fieldsOf(current), ...typed.current };
    edit({});
    const next = {
      movieQuotaLimit: form.movies.trim() === "" ? null : whole(form.movies),
      movieQuotaDays: form.movieDays.trim() === "" ? current.movieQuotaDays : whole(form.movieDays),
      tvQuotaLimit: form.seasons.trim() === "" ? null : whole(form.seasons),
      tvQuotaDays: form.tvDays.trim() === "" ? current.tvQuotaDays : whole(form.tvDays),
    };
    if (JSON.stringify(next) !== JSON.stringify(current)) limits.save(u, next);
  };
  // A field still being typed in when the dialog closes is saved too: no blur arrives then.
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => () => latest.current(), []);

  if (!current) return <p className="perm-muted">Their limit couldn&apos;t be read. Reload to try again.</p>;
  const limited = current.movieQuotaLimit != null || current.tvQuotaLimit != null;

  const toggle = (on: boolean) => {
    edit({});
    limits.save(u, {
      movieQuotaLimit: on ? DEFAULT_LIMIT : null,
      movieQuotaDays: current.movieQuotaDays || DEFAULT_DAYS,
      tvQuotaLimit: on ? DEFAULT_LIMIT : null,
      tvQuotaDays: current.tvQuotaDays || DEFAULT_DAYS,
    });
  };

  const field = (key: Field, label: string) => (
    <input
      data-changes
      type="number"
      inputMode="numeric"
      min={1}
      className="perm-field member-number"
      aria-label={label}
      value={draft[key] ?? fieldsOf(current)[key]}
      onChange={(e) => edit({ ...typed.current, [key]: e.target.value })}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
  const used = (n: number, limit: number | null) => (limit == null ? `${n} used now` : `${n} of ${limit} used now`);

  return (
    <div className="member-limit-form">
      <div className="member-limit-head">
        <strong>Limit requests</strong>
        <Toggle on={limited} onChange={toggle} label="Limit requests" color="var(--primary)" saves />
      </div>
      {limited && (
        <>
          <div className="member-limit-row">
            <span>Movies</span>
            {field("movies", "Movies allowed")}
            <span>every</span>
            {field("movieDays", "Days for movies")}
            <span>days</span>
          </div>
          <div className="member-limit-row">
            <span>Seasons</span>
            {field("seasons", "Seasons allowed")}
            <span>every</span>
            {field("tvDays", "Days for seasons")}
            <span>days</span>
          </div>
          <p className="perm-muted">Leave a number empty for no limit.</p>
        </>
      )}
      <p className="perm-muted">
        Movies: {used(u.movieQuota?.used ?? 0, current.movieQuotaLimit)}. Seasons: {used(u.tvQuota?.used ?? 0, current.tvQuotaLimit)}.
      </p>
      <LimitSaveError limits={limits} userId={u.id} />
    </div>
  );
}
