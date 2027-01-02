"use client";
// ============================================================
// AERIE — Discover, the start page
// "Is it here, and can I have it?" One tree for desktop and phone,
// laid out in styles/discover.css. Sections with nothing in them are
// left out. The levels only decide what to show: the server leaves
// out the data and refuses the actions itself.
// ============================================================
import React, { useState } from "react";
import { useRefresh, useSnapshot } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { useFeed } from "@/components/hooks/useFeed";
import { LeavingRow } from "@/components/leaving/LeavingRow";
import { AnnouncementBanner } from "@/components/announcements/AnnouncementBanner";
import { RequestDialog } from "@/components/requests/RequestDialog";
import { Hero } from "@/components/views/discover/Hero";
import { YoureWatching } from "@/components/views/discover/YoureWatching";
import { CarryOn } from "@/components/views/discover/CarryOn";
import { YourRequests } from "@/components/views/discover/YourRequests";
import { useMyRequests } from "@/components/views/requests/useMyRequests";
import { NewHere } from "@/components/views/discover/NewHere";
import { ComingSoon } from "@/components/views/discover/ComingSoon";
import { WatchedHere } from "@/components/views/discover/WatchedHere";
import { TitleRow } from "@/components/views/discover/TitleRow";
import { Because } from "@/components/views/discover/Because";
import { OutSoon } from "@/components/views/discover/OutSoon";
import { GenreRow } from "@/components/views/discover/GenreRow";
import { SearchResults } from "@/components/views/discover/SearchResults";
import { useSearch, useSearchQuery } from "@/components/views/discover/useSearch";
import { Surprise } from "@/components/views/discover/Surprise";
import { PosterRowPlaceholder, RequestsPlaceholder } from "@/components/views/discover/Placeholders";
import { atLeast } from "@/lib/auth/sections";
import { popularTitles, titleKey } from "@/lib/discoverView";
import type { NewHereItem } from "@/lib/data/newHere";
import type { WatchedItem } from "@/lib/data/watchedHere";
import type { DiscoverItem, RequestStatus } from "@/lib/types";

export function Discover() {
  const { user, levels } = usePortal();
  const upcoming = useSnapshot((s) => s.upcoming);
  const discover = useSnapshot((s) => s.discover);
  const refresh = useRefresh();
  const read = atLeast(levels, "requests", "read");
  const write = atLeast(levels, "requests", "write");
  const library = atLeast(levels, "library", "read");
  const newHere = useFeed<NewHereItem>("/api/discover/new", library);
  const watched = useFeed<WatchedItem>("/api/discover/week", library);
  const watchlist = useFeed<DiscoverItem>("/api/discover/watchlist", read);
  const mine = useMyRequests(read);
  const [dialog, setDialog] = useState<{ pick: DiscoverItem } | null>(null);
  // The feeds are cached upstream, so a request made here is remembered here.
  const [sent, setSent] = useState<Record<string, RequestStatus>>({});

  const canSearch = read || library;
  const [query, setQuery] = useSearchQuery();
  const search = useSearch(canSearch ? query : "");
  const searching = canSearch && query.trim() !== "";

  const popular = popularTitles(discover);
  const onRequest = write ? (pick: DiscoverItem) => setDialog({ pick }) : undefined;
  const hero = [...popular, ...watchlist.items].find((item) => item.backdrop)?.backdrop;

  return (
    <div className="disc custom-scrollbar">
      <Hero image={hero} canSearch={canSearch} canRequest={write} query={query} onQuery={setQuery} onSearch={search.now} notice={<AnnouncementBanner />} />
      {searching ? (
        <SearchResults search={search} sent={sent} onRequest={onRequest} />
      ) : (
        <>
          {library && <Surprise />}
          <div className="disc-sections">
            <YoureWatching userId={user.id} />
            {library && <CarryOn />}
            {read && (mine.loading ? <RequestsPlaceholder /> : <YourRequests requests={mine.data?.items ?? []} />)}
            {library && (newHere.loading ? <PosterRowPlaceholder id="new" title="New here" /> : <NewHere items={newHere.items} />)}
            {library && <ComingSoon upcoming={upcoming} />}
            {library && read && <Because sent={sent} onRequest={onRequest} />}
            {library && (watched.loading ? <PosterRowPlaceholder id="watched" title="Watched here this week" /> : <WatchedHere items={watched.items} />)}
            <TitleRow id="popular" title="Popular right now" items={popular} sent={sent} onRequest={onRequest} />
            {read && <OutSoon sent={sent} onRequest={onRequest} />}
            {read && <GenreRow />}
            {read &&
              (watchlist.loading ? (
                <PosterRowPlaceholder id="watchlist" title="Your watchlist" answer />
              ) : (
                <TitleRow id="watchlist" title="Your watchlist" items={watchlist.items} sent={sent} onRequest={onRequest} />
              ))}
            {library && <LeavingRow />}
          </div>
        </>
      )}
      {dialog && (
        <RequestDialog
          target={{ tmdbId: Number(dialog.pick.id), kind: dialog.pick.kind, title: dialog.pick.title, year: dialog.pick.year, art: dialog.pick.art }}
          onClose={() => setDialog(null)}
          onSent={(result) => {
            if (!result.ok) return;
            setSent((s) => ({ ...s, [titleKey(dialog.pick)]: result.autoApproved ? "approved" : "pending" }));
            refresh();
            watchlist.reload();
            mine.reload();
          }}
        />
      )}
    </div>
  );
}
