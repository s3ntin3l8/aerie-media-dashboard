"use client";
// ============================================================
// AERIE — Library: every movie and series, as posters
// One tree for desktop and phone (styles/library.css). The titles come
// from /api/library, which checks `library`; the search, the chip, the
// genre and the order are in the address. The order is also remembered on the device.
// ============================================================
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CollectionGrid } from "@/components/library/CollectionGrid";
import { useDownloads } from "@/components/downloads/useDownloads";
import { LibraryGrid, LoadMore } from "@/components/library/LibraryGrid";
import { MissingSources, NoMatch, NotSetUp, Unreadable } from "@/components/library/LibraryNotices";
import { LibraryChips, LibraryGenreControl, LibraryGenreLine, LibrarySearch, LibrarySortControl } from "@/components/library/LibraryToolbar";
import { DEFAULT_SORT, pageHref, readState, type LibraryState } from "@/components/library/libraryUrl";
import { leaveLibrary, placeFor } from "@/components/library/memory";
import { SelectionBar } from "@/components/library/SelectionBar";
import { downloadsByTitle } from "@/components/library/text";
import { rememberSort, useRememberedSort } from "@/components/library/sortMemory";
import { useCollections } from "@/components/library/useCollections";
import { useLibrary } from "@/components/library/useLibrary";
import { useSelection } from "@/components/library/useSelection";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { Icon } from "@/components/primitives";
import { Loading, Skeleton } from "@/components/Skeleton";
import { useRefresh } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { atLeast } from "@/lib/auth/sections";
import "@/styles/collections.css";

export const SEARCH_DELAY_MS = 250;

const show = (href: string) => window.history.replaceState(null, "", href);

export function Library() {
  const { levels, role, user } = usePortal();
  const write = atLeast(levels, "library", "write");
  const phone = useIsMobile();
  const params = new URLSearchParams(useSearchParams()?.toString());
  const remembered = useRememberedSort();
  const state = readState(params, write, remembered);
  // A remembered order is written into the address, like a chosen one.
  const unnamed = state.sort !== DEFAULT_SORT && params.get("sort") !== state.sort;
  // What the list depends on besides the query: an admin's preview changes what may be seen.
  const viewer = `${user.id}:${role}:${write}`;
  const coll = state.view === "collections";
  // Also read elsewhere: the chip says how many there are.
  const collections = useCollections(coll ? state.q : "", viewer);
  const list = useLibrary(state, viewer, remembered !== undefined);
  const placeKey = coll ? `${list.key} collections` : list.key;
  const queue = useDownloads(atLeast(levels, "downloads", "read"));
  const downloads = useMemo(() => downloadsByTitle(queue.data?.items ?? []), [queue.data]);
  const selection = useSelection(list.data?.items ?? [], write);
  const refresh = useRefresh();

  const [text, setText] = useState(state.q);
  const written = useRef(state.q);
  // The address changed by itself (back, forward, a link): the field follows it.
  useEffect(() => {
    if (state.q === written.current) return;
    written.current = state.q;
    setText(state.q);
  }, [state.q]);

  const bare = readState(new URLSearchParams(), write, remembered).sort;
  const href = pageHref(state, bare);
  useEffect(() => {
    if (unnamed) show(href);
  }, [unnamed, href]);

  const go = (patch: Partial<LibraryState>) => {
    const next = { ...state, q: text.trim(), ...patch };
    written.current = next.q;
    // Only the control's choice is remembered, not an order that came with a link.
    if (patch.sort) rememberSort(patch.sort);
    show(pageHref(next, patch.sort ?? bare));
  };
  const search = useRef(go);
  useEffect(() => {
    search.current = go;
  });
  useEffect(() => {
    if (text.trim() === written.current) return;
    const timer = setTimeout(() => search.current({}), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const root = useRef<HTMLDivElement>(null);
  // On a phone the shell's page scrolls, on a desktop this one does.
  const scroller = () => root.current?.closest<HTMLElement>(".aerie-mobile-scroll") ?? root.current;
  const [back] = useState(() => placeFor(placeKey)?.scrollTop);
  useLayoutEffect(() => {
    if (back === undefined) return;
    const restore = () => {
      const el = scroller();
      if (el) el.scrollTop = back;
    };
    restore();
    // Once more, after the router has done its own scrolling.
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [back]);

  const remember = (e: React.MouseEvent) => {
    // A title or a collection, or an app named in a notice.
    if (!(e.target as HTMLElement).closest('a.aerie-lib-tile, a.aerie-coll-tile, a[href^="/s/"]') || !list.data || !list.current) return;
    const shown = coll && collections.data && collections.current ? { key: collections.key, data: collections.data } : undefined;
    leaveLibrary({ key: placeKey, data: list.data, scrollTop: scroller()?.scrollTop ?? 0, collections: shown }, href);
  };

  const { data } = list;
  const counts = data?.counts;
  const unconfigured = data !== null && data.sources.length === 0;
  const down = data !== null && data.sources.some((s) => !s.ok);
  // Like the chips: no total when a part of it can't be read.
  const total = counts && !down ? counts.movie.all + counts.series.all : undefined;
  const narrowed = state.view !== "all" || state.q !== "" || state.genre !== "";
  const clear = () => {
    setText("");
    go({ view: "all", q: "", genre: "" });
  };

  const known = collections.data?.configured ? collections.data.total : undefined;
  const searchField = <LibrarySearch value={text} total={coll ? known : total} noun={coll ? "collection" : "title"} phone={phone} onChange={setText} onSubmit={() => go({})} />;
  // On a phone a long press starts it; the button is there for keyboards and screen readers, and shows itself when focused.
  const select = write && !coll && (
    <button type="button" className={phone ? "btn btn-secondary aerie-lib-selectkey" : "btn btn-secondary"} data-offline-ok onClick={() => (selection.on ? selection.stop() : selection.start())}>
      {selection.on ? "Done" : "Select"}
    </button>
  );
  const space = write && (
    <Link href="/library/space" className={phone ? "btn btn-secondary btn-icon aerie-lib-spacelink" : "btn btn-secondary"} aria-label={phone ? "Free up space" : undefined}>
      {phone ? <span aria-hidden="true"><Icon name="compress" size={20} /></span> : "Free up space"}
    </Link>
  );
  const numbers = (
    <Link href="/library/numbers" className={phone ? "btn btn-secondary btn-icon aerie-lib-spacelink" : "btn btn-secondary"} aria-label={phone ? "In numbers" : undefined}>
      {phone ? <span aria-hidden="true"><Icon name="bar_chart" size={20} /></span> : "In numbers"}
    </Link>
  );
  const sort = !coll && <LibrarySortControl sort={state.sort} write={write} phone={phone} onSort={(s) => go({ sort: s })} />;

  const genre = { genre: state.genre, genres: data?.genres, onGenre: (key: string) => go({ genre: key }) };

  return (
    <div ref={root} className="aerie-lib custom-scrollbar" data-phone={phone || undefined} data-selecting={(selection.on && !coll) || undefined} onClickCapture={remember}>
      <header className="aerie-lib-head">
        <h1>Library</h1>
        {phone && sort}
        {phone && select}
        {phone && space}
        {phone && numbers}
        {searchField}
      </header>
      <div className="aerie-lib-bar">
        <LibraryChips
          view={state.view}
          counts={counts}
          sources={data?.sources}
          write={write}
          collections={known}
          onView={(view) => {
            if (view === "collections") selection.stop();
            go({ view });
          }}
        />
        {!phone && (
          <div className="aerie-lib-tools">
            {numbers}
            {space}
            {select}
            {!unconfigured && !coll && <LibraryGenreControl {...genre} />}
            {sort}
          </div>
        )}
      </div>
      {phone && !unconfigured && !coll && <LibraryGenreLine {...genre} total={list.current && !down ? data?.total : undefined} />}

      {coll && !unconfigured && (
        <CollectionGrid
          list={collections}
          q={state.q}
          onClear={() => {
            setText("");
            go({ q: "" });
          }}
        />
      )}
      {coll && unconfigured && <NotSetUp admin={role === "admin"} />}
      {!coll && (
        <>
        {data && <MissingSources sources={data.sources} />}
        {list.failed && <Unreadable onRetry={list.retry} />}
        {!data && !list.failed && (
          <Loading label="Loading the library…">
            <ul className="aerie-lib-grid">
              {Array.from({ length: 12 }, (_, i) => (
                <li key={i}>
                  <span className="aerie-lib-room"><Skeleton w="100%" h="100%" radius={10} /></span>
                  <Skeleton w="70%" h={14} radius={6} />
                </li>
              ))}
            </ul>
          </Loading>
        )}
        {unconfigured && <NotSetUp admin={role === "admin"} />}
        {data && !unconfigured && data.total === 0 && list.current && !down && !narrowed && (
          <p className="aerie-lib-empty">Nothing in the library yet.</p>
        )}
        {data && !unconfigured && data.total === 0 && list.current && narrowed && (
          <NoMatch q={state.q} mayRequest={atLeast(levels, "requests", "write")} onClear={clear} onAllGenres={state.genre ? () => go({ genre: "" }) : undefined} />
        )}

        {data && data.items.length > 0 && !(list.failed && !list.current) && (
          <div aria-busy={!list.current || undefined} className="aerie-lib-list">
            <LibraryGrid items={data.items} downloads={downloads} phone={phone} selection={selection} canSelect={write} />
            {list.hasMore && <LoadMore shown={data.items.length} loading={list.loadingMore} failed={list.moreFailed} onMore={list.loadMore} />}
          </div>
        )}
        </>
      )}
      {write && !coll && (
        <SelectionBar
          selection={selection}
          shown={data?.items ?? []}
          onChanged={() => {
            list.retry();
            refresh();
          }}
        />
      )}
    </div>
  );
}
