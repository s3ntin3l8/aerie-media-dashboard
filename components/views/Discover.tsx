"use client";
// ============================================================
// AERIE — Discover, the start page
// "Is it here, and can I have it?" One tree for desktop and phone,
// laid out in styles/discover.css. Sections with nothing in them are
// left out. The levels only decide what to show: the server leaves
// out the data and refuses the actions itself.
// ============================================================
import React, { useState } from "react";
import { useData, useRefresh } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { useFeed } from "@/components/hooks/useFeed";
import { RequestModal } from "@/components/modals/RequestModal";
import { Hero } from "@/components/views/discover/Hero";
import { YoureWatching } from "@/components/views/discover/YoureWatching";
import { YourRequests } from "@/components/views/discover/YourRequests";
import { useMyRequests } from "@/components/views/requests/useMyRequests";
import { NewHere } from "@/components/views/discover/NewHere";
import { ComingSoon } from "@/components/views/discover/ComingSoon";
import { TitleRow } from "@/components/views/discover/TitleRow";
import { SearchResults } from "@/components/views/discover/SearchResults";
import { useSearch, useSearchQuery } from "@/components/views/discover/useSearch";
import { submitRequest } from "@/app/(portal)/requests/actions";
import { atLeast } from "@/lib/auth/sections";
import { popularTitles, titleKey } from "@/lib/discoverView";
import type { NewHereItem } from "@/lib/data/newHere";
import type { DiscoverItem, RequestStatus } from "@/lib/types";

export function Discover() {
  const { user, levels } = usePortal();
  const { upcoming, discover } = useData();
  const refresh = useRefresh();
  const read = atLeast(levels, "requests", "read");
  const write = atLeast(levels, "requests", "write");
  const library = atLeast(levels, "library", "read");
  const newHere = useFeed<NewHereItem>("/api/discover/new", library);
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
      <Hero image={hero} canSearch={canSearch} canRequest={write} query={query} onQuery={setQuery} onSearch={search.now} />
      {searching ? (
        <SearchResults search={search} sent={sent} onRequest={onRequest} />
      ) : (
        <div className="disc-sections">
          <YoureWatching userId={user.id} />
          {read && <YourRequests requests={mine.data?.items ?? []} />}
          {library && <NewHere items={newHere.items} />}
          {library && <ComingSoon upcoming={upcoming} />}
          <TitleRow id="popular" title="Popular right now" items={popular} sent={sent} onRequest={onRequest} />
          {read && <TitleRow id="watchlist" title="Your watchlist" items={watchlist.items} sent={sent} onRequest={onRequest} />}
        </div>
      )}
      {dialog && (
        <RequestModal
          open
          mode="request"
          initialPick={dialog.pick}
          onClose={() => setDialog(null)}
          onSubmit={async (pick, quality, seasons) => {
            const picked = Object.keys(seasons).filter((k) => seasons[Number(k)]).map(Number);
            const result = await submitRequest(pick, picked, quality);
            if (result.ok) {
              setSent((s) => ({ ...s, [titleKey(pick)]: result.autoApproved ? "approved" : "pending" }));
              refresh();
              watchlist.reload();
              mine.reload();
            }
            return result;
          }}
          onAct={() => {}}
        />
      )}
    </div>
  );
}
