"use client";
// ============================================================
// AERIE — "Optimize files": smaller files for very large titles.
// The list, the searches and what is being replaced. On a phone the
// releases of a title are a page of their own; which one is open is
// `?open=` in the address, so that back works.
// ============================================================
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { FilterSentence, parseFilter, type Filter } from "@/components/space/FilterSentence";
import { parseFind, targetKey, type FindTarget } from "@/components/space/findLink";
import { fileText, listNotes, orderChoices, scoreNumber } from "@/components/space/optimizeText";
import { ReleaseChoices } from "@/components/space/ReleaseChoices";
import { ReplacedRows } from "@/components/space/ReplacedRows";
import { FindButton, Glyph, Poster, TitleRow } from "@/components/space/TitleRow";
import { SEARCH_MAX, useReleaseSearches, type Search } from "@/components/space/useReleaseSearches";
import { isRunning, useLargeFiles, useReplacements } from "@/components/space/useSpaceLists";
import { fmtBytes } from "@/lib/format";
import { DEFAULT_MIN_GB, type LargeFile, type LargeItem } from "@/lib/media/largeTypes";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/optimize.css";
import { PILL, RowPlaceholders, SMALL_COVER } from "@/components/Placeholders";

export const FILTER_KEY = "aerie.space.filter";
const DEFAULT_FILTER: Filter = { kind: "movie", minGb: DEFAULT_MIN_GB };
const UNREADABLE = "The details of this file can’t be read, so nothing is allowed to replace it.";

/** A movie, or one season: what is searched for and replaced. */
interface Entry {
  target: FindTarget;
  title: string;
  sub: string;
  poster?: string;
  file: LargeFile;
  sizeBytes: number;
}

function entriesOf(item: LargeItem): Entry[] {
  const base = { title: item.title, poster: item.poster };
  if (item.kind === "movie") {
    const sub = item.year ? `Movie, ${item.year}` : "Movie";
    return [{ ...base, target: { kind: "movie", tmdbId: item.tmdbId }, sub, file: item.file, sizeBytes: item.file.facts.sizeBytes }];
  }
  return item.seasons
    .filter((s) => s.season > 0)
    .map((s) => ({
      ...base,
      target: { kind: "series", tvdbId: item.tvdbId, season: s.season } as const,
      sub: `Season ${s.season}`,
      file: s,
      sizeBytes: s.facts.sizeBytes,
    }));
}

function address(open: string | null, push: boolean) {
  const query = new URLSearchParams(window.location.search);
  query.delete("find");
  if (open) query.set("open", open);
  else query.delete("open");
  const url = `${window.location.pathname}?${query}`;
  if (push) window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

export function OptimizeTab() {
  const phone = useIsMobile();
  const params = useSearchParams();
  const openKey = params?.get("open") ?? null;
  const find = params?.get("find") ?? null;

  const [filter, setFilter] = useState<Filter | null>(null);
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(FILTER_KEY);
    } catch {}
    setFilter(parseFilter(stored, DEFAULT_FILTER));
  }, []);
  const change = (next: Filter) => {
    setFilter(next);
    setSelected([]);
    try {
      localStorage.setItem(FILTER_KEY, JSON.stringify(next));
    } catch {}
  };

  const large = useLargeFiles(filter && { kind: filter.kind, minGb: filter.minGb[filter.kind] });
  const reloadLarge = large.reload;
  const replaced = useReplacements(reloadLarge);
  const { searches, batch, enqueue, stop, put } = useReleaseSearches();
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  /** Whether the open page was added to the history, so that back closes it. */
  const pushed = useRef(false);

  const show = useCallback(
    (key: string) => {
      setMessage(null);
      // Already open: another history entry would make back need two presses.
      if (openKey === key) return;
      address(key, phone);
      pushed.current = phone;
    },
    [phone, openKey],
  );
  const close = () => {
    if (pushed.current) window.history.back();
    else address(null, false);
    pushed.current = false;
  };
  const findOne = (target: FindTarget) => {
    if (batch && batch.total - batch.done >= SEARCH_MAX) {
      setMessage(`${SEARCH_MAX} searches are waiting. Try again when one has finished.`);
      return;
    }
    enqueue([target]);
    show(targetKey(target));
  };

  // A link to a title: open it and search. It never replaces anything.
  const [linked, setLinked] = useState<FindTarget | null>(null);
  useEffect(() => {
    const target = parseFind(find);
    if (!target) return;
    setLinked(target);
    enqueue([target]);
    address(targetKey(target), false);
  }, [find, enqueue]);

  const running = replaced.items.filter(isRunning);
  const beingReplaced = (t: FindTarget) =>
    running.some((r) =>
      t.kind === "movie" ? r.kind === "movie" && r.externalId === t.tmdbId : r.kind === "series" && r.externalId === t.tvdbId && r.season === t.season,
    );
  const entries = large.items.flatMap(entriesOf);
  const byKey = new Map(entries.map((e) => [targetKey(e.target), e]));
  const picked = selected.filter((key) => byKey.has(key) && !searches[key]);

  const started = (key: string) => (text: string) => {
    put(key, null);
    setMessage(text);
    close();
    replaced.reload();
    reloadLarge();
  };
  const expired = (key: string) => (text: string) => {
    const search = searches[key];
    if (search) put(key, { target: search.target, about: search.about, status: "expired", message: text });
  };

  /** What a search has come to, below its title or on its page. */
  const result = (key: string, target: FindTarget) => {
    const search = searches[key];
    if (beingReplaced(target)) return <p className="opt-wait">This is being replaced.</p>;
    if (!search) {
      return <FindButton label="Find smaller ones" name={byKey.get(key)?.title ?? "this title"} onClick={() => findOne(target)} />;
    }
    if (search.status === "queued" || search.status === "searching") {
      return (
        <p className="opt-wait" role="status">
          {search.status === "queued" ? "Waiting for its turn." : "Asking the indexers. This can take a minute."}
        </p>
      );
    }
    if (search.status === "done") {
      return (
        <ReleaseChoices
          key={search.searchId}
          search={search}
          phone={phone}
          onCancel={phone ? undefined : close}
          onStarted={started(key)}
          onExpired={expired(key)}
        />
      );
    }
    return (
      <div className="opt-failed">
        <p role="alert">{search.status === "expired" ? "These results are too old now." : "message" in search && search.message}</p>
        <FindButton label="Search again" name={byKey.get(key)?.title ?? search.about?.title ?? "this title"} onClick={() => findOne(target)} />
      </div>
    );
  };

  /** The right hand side of a row. */
  const action = (entry: Entry, key: string) => {
    const search: Search | undefined = searches[key];
    if (beingReplaced(entry.target)) return <span className="opt-wait">Being replaced</span>;
    if (!entry.file.facts.readable) return <span className="opt-wait">{UNREADABLE}</span>;
    const name = entry.target.kind === "movie" ? entry.title : `${entry.title}, ${entry.sub}`;
    if (!search) return <FindButton label="Find smaller ones" name={name} onClick={() => findOne(entry.target)} />;
    if (search.status === "queued") return <span className="opt-wait">Waiting</span>;
    if (search.status === "searching") return <span className="opt-wait">Searching…</span>;
    // Open below the row, the rest is said there.
    if (!phone && openKey === key) {
      return search.status === "done" && entry.file.score !== undefined ? <span className="opt-now">Score now {scoreNumber(entry.file.score)}</span> : null;
    }
    if (search.status !== "done") return <FindButton label="Search again" name={name} onClick={() => findOne(entry.target)} />;
    const count = orderChoices(search.releases, search.checks).allowed.length;
    return (
      <button type="button" data-offline-ok className="btn btn-secondary" aria-label={`Show the releases of ${name}`} onClick={() => show(key)}>
        {count === 0 ? "Nothing smaller found" : `${count} smaller ${count === 1 ? "one" : "ones"}`}
      </button>
    );
  };

  const row = (entry: Entry, nested?: boolean) => {
    const key = targetKey(entry.target);
    const searchable = !beingReplaced(entry.target) && entry.file.facts.readable && !searches[key];
    const checked = picked.includes(key);
    return (
      <TitleRow
        key={key}
        nested={nested}
        title={entry.title}
        sub={entry.sub}
        poster={entry.poster}
        size={fmtBytes(entry.sizeBytes)}
        text={fileText(entry.file.facts, entry.file.quality)}
        select={
          searchable
            ? {
                checked,
                disabled: !checked && picked.length >= SEARCH_MAX,
                onChange: (on) => setSelected(on ? [...picked, key] : picked.filter((k) => k !== key)),
              }
            : undefined
        }
        action={action(entry, key)}
      >
        {!phone && openKey === key && searches[key] && <div className="opt-open">{result(key, entry.target)}</div>}
      </TitleRow>
    );
  };

  // A title a link opened that isn't in the list: under the limit, or of the other kind.
  const extra = linked && !byKey.has(targetKey(linked)) ? linked : null;
  const extraKey = extra ? targetKey(extra) : null;

  if (phone && openKey) {
    const entry = byKey.get(openKey);
    const search = searches[openKey];
    const target = entry?.target ?? search?.target ?? parseFind(openKey);
    const about = search?.about;
    if (target) {
      const score = entry?.file.score ?? about?.score;
      const size = entry?.sizeBytes ?? about?.sizeBytes;
      return (
        <div className="opt-page">
          <button type="button" data-offline-ok className="opt-back" onClick={close}>
            <Glyph name="chevron_left" size={22} /> Free up space
          </button>
          <div className="opt-page-head">
            <Poster src={entry?.poster ?? about?.poster} />
            <div>
              <h1>{entry?.title ?? about?.title ?? (search ? "Looking it up…" : "This title")}</h1>
              {target.kind === "series" && <p>Season {target.season}</p>}
              {size !== undefined && (
                <p>
                  <strong>{fmtBytes(size)} now</strong>
                  {score !== undefined && `, score ${scoreNumber(score)}`}
                </p>
              )}
              {(entry || about) && <p>{entry ? fileText(entry.file.facts, entry.file.quality) : fileText(about!.facts)}</p>}
            </div>
          </div>
          {result(openKey, target)}
        </div>
      );
    }
  }

  const { page } = large;
  const noun = filter?.kind === "series" ? "series" : "movies";

  return (
    <>
      {filter && <FilterSentence filter={filter} onChange={change} />}
      <p className="space-keeps">
        You choose every replacement. The resolution stays the same, and Dolby Vision and object sound are kept if the file has them. A language that would be lost, or can’t be compared, is shown as a warning.
      </p>
      <p className="opt-message" role="status">
        {message}
      </p>

      {batch && (
        <div className="opt-bar">
          <p role="status">{`Searching ${Math.min(batch.done + 1, batch.total)} of ${batch.total}…`}</p>
          <progress value={batch.done} max={batch.total} aria-label="Searches done" />
          <button type="button" data-offline-ok className="btn btn-secondary" onClick={stop}>
            Stop
          </button>
        </div>
      )}
      {picked.length > 0 && (
        <div className="opt-bar">
          <p>
            {picked.length} selected{picked.length >= SEARCH_MAX && `, the most at a time`}
          </p>
          <button
            type="button"
            data-changes
            className="btn btn-primary"
            onClick={() => {
              const left = enqueue(picked.map((key) => byKey.get(key)!.target)).map(targetKey);
              setSelected(left);
              setMessage(
                left.length === 0
                  ? null
                  : `${left.length} didn’t fit: at most ${SEARCH_MAX} searches at a time. ${left.length === 1 ? "It stays" : "They stay"} selected.`,
              );
            }}
          >
            Find smaller ones for {picked.length}
          </button>
          <button type="button" data-offline-ok className="btn btn-secondary" onClick={() => setSelected([])}>
            Clear
          </button>
        </div>
      )}

      {extra && extraKey && (
        <ul className="opt-list">
          <TitleRow
            title={searches[extraKey]?.about?.title ?? "The title you asked for"}
            sub={extra.kind === "series" ? `Season ${extra.season}` : "Movie"}
            poster={searches[extraKey]?.about?.poster}
            size={searches[extraKey]?.about ? fmtBytes(searches[extraKey].about!.sizeBytes) : ""}
            text={searches[extraKey]?.about ? fileText(searches[extraKey].about!.facts) : ""}
            action={
              openKey === extraKey ? null : (
                <button type="button" data-offline-ok className="btn btn-secondary" onClick={() => show(extraKey)}>
                  {searches[extraKey]?.status === "done" ? "Show the releases" : "Show"}
                </button>
              )
            }
          >
            {openKey === extraKey && <div className="opt-open">{result(extraKey, extra)}</div>}
          </TitleRow>
        </ul>
      )}

      {!page && large.loading && <RowPlaceholders label="Reading the library…" art={SMALL_COVER} tail={PILL} />}
      {large.failed && !large.loading && (
        <div className="opt-failed">
          <p role="alert">The list couldn’t be read.</p>
          <button type="button" data-offline-ok className="btn btn-secondary" onClick={reloadLarge}>
            Try again
          </button>
        </div>
      )}
      {page && !page.configured && <p className="opt-empty">{noun === "movies" ? "Movies" : "Series"} can’t be listed: the service for them isn’t set up.</p>}
      {page && page.configured && page.ok && (
        <>
          {listNotes(page).map((note) => (
            <p key={note} className="opt-note">
              {note}
            </p>
          ))}
          {page.total === 0 && <p className="opt-empty">{`No ${noun} over ${page.minGb} GB${noun === "series" ? " per episode" : ""}.`}</p>}
          <ul className="opt-list">
            {large.items.map((item) => {
              if (item.kind === "movie") return row(entriesOf(item)[0]);
              return (
                <li key={`series:${item.tvdbId}`} className="opt-item">
                  <div className="opt-row">
                    <span />
                    <Poster src={item.poster} />
                    <div className="opt-title">
                      <strong>{item.title}</strong>
                      <span>{item.year ? `Series, ${item.year}` : "Series"}</span>
                    </div>
                    <div className="opt-file">
                      <strong>{fmtBytes(item.sizeBytes)}</strong>
                      <span>{fmtBytes(item.averageBytes)} per episode</span>
                    </div>
                    <span />
                  </div>
                  {item.filesRead ? (
                    <ul className="opt-seasons">{entriesOf(item).map((e) => row(e, true))}</ul>
                  ) : (
                    <p className="opt-wait">The files of this series couldn’t be read.</p>
                  )}
                </li>
              );
            })}
          </ul>
          {large.items.length < page.total && (
            <BusyButton data-offline-ok className="btn btn-secondary opt-more" busy={large.loading} busyText="Reading" onClick={large.more}>
              Show more
            </BusyButton>
          )}
        </>
      )}
      <ReplacedRows items={replaced.items} onChanged={() => { replaced.reload(); reloadLarge(); }} />
    </>
  );
}
