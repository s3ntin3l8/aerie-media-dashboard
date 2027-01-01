// Titles in the lists open their page, for people with `library` read only.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
const data = vi.hoisted(() => ({ nowPlaying: [] as unknown[], services: [] as unknown[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/(portal)/actions", () => ({ signOutAction: vi.fn(), setFavoritesAction: vi.fn() }));
vi.mock("@/app/(portal)/admin/actions", () => ({}));
vi.mock("@/app/(portal)/requests/actions", () => ({}));
vi.mock("@/app/(portal)/announcements/actions", () => ({}));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useSnapshot: (pick: (s: unknown) => unknown) => pick(data), useSnapshotTime: () => 0 }));

import { TitleLink } from "@/components/title/TitleLink";
import { TitleRow } from "@/components/views/discover/TitleRow";
import { SearchResults } from "@/components/views/discover/SearchResults";
import { NewHere } from "@/components/views/discover/NewHere";
import { ComingSoon } from "@/components/views/discover/ComingSoon";
import { YourRequests } from "@/components/views/discover/YourRequests";
import { RequestRow } from "@/components/views/requests/RequestRow";
import { WaitingRow } from "@/components/views/requests/WaitingRow";
import { WaitingDetail } from "@/components/views/requests/WaitingDetail";
import { StreamItem } from "@/components/streams/StreamItem";
import { DownloadRow, StuckCard } from "@/components/downloads/DownloadParts";

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, library: "read" };
  data.nowPlaying = [];
});

const item = { id: "5", title: "Show", kind: "series" as const, year: 2025, rating: 1, state: null, overview: "", tvdbId: 700 };
const request = { id: "os-1", title: "Film", kind: "movie" as const, year: 2025, tmdbId: 9, state: "waiting" as const, asked: "1 Jan" };
const waiting = { id: "os-1", title: "Film", kind: "movie" as const, year: 2025, tmdbId: 9, requesterName: "Cleo" };
const actions = { write: false, busy: null, onApprove: vi.fn(), onDecline: vi.fn() };
const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

describe("title links", () => {
  it("link a title only with `library` read and an id", () => {
    const view = render(<TitleLink kind="movie" tmdbId={9}>Film</TitleLink>);
    expect(href("Film")).toBe("/library/movie/9");
    view.rerender(<TitleLink kind="series" tmdbId={9}>Show</TitleLink>);
    expect(screen.queryByRole("link")).toBeNull();
    viewer.levels = NO_LEVELS;
    view.rerender(<TitleLink kind="movie" tmdbId={9}>Film</TitleLink>);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Film")).toBeInTheDocument();
  });

  it("are beside the Request button, not around it", () => {
    render(<TitleRow id="p" title="Popular" items={[item]} sent={{}} onRequest={vi.fn()} />);
    expect(href("Show")).toBe("/library/series/700");
    expect(screen.getByRole("button", { name: "Request Show" }).closest("a")).toBeNull();
    expect(screen.getByRole("link", { name: "Show" }).querySelector("button")).toBeNull();
  });

  it("are in search results", () => {
    render(<SearchResults search={{ items: [item], loading: false, failed: false, answered: "s", now: vi.fn() }} sent={{}} onRequest={vi.fn()} />);
    expect(href("Show")).toBe("/library/series/700");
    expect(screen.getByRole("button", { name: "Request Show" }).closest("a")).toBeNull();
  });

  it("are in New here, Coming soon and Your requests", () => {
    render(
      <>
        <NewHere items={[{ id: "n", title: "Fresh", kind: "movie", tmdbId: 3, added: new Date().toISOString() }]} />
        <ComingSoon upcoming={[{ id: "u", title: "Airing", kind: "series", tvdbId: 4, when: new Date(Date.now() + 3 * 86_400_000).toISOString(), ep: "S01E01", svc: "sonarr", monitored: true }]} />
        <YourRequests requests={[request]} />
      </>,
    );
    expect(href("Fresh")).toBe("/library/movie/3");
    expect(href("Airing")).toBe("/library/series/4");
    expect(href("Film")).toBe("/library/movie/9");
  });

  it("are on the requests page and in the approval inbox", () => {
    render(
      <ul>
        <RequestRow request={request} write canQuality onChange={vi.fn()} onCancel={vi.fn()} onAskAgain={vi.fn()} />
        <WaitingRow request={waiting} {...actions} />
      </ul>,
    );
    expect(screen.getAllByRole("link", { name: "Film" })).toHaveLength(2);
    render(<WaitingDetail request={{ ...waiting, title: "Detail" }} count={1} onBack={vi.fn()} {...actions} />);
    expect(href("Detail")).toBe("/library/movie/9");
  });

  it("is on a stream, unless the whole row already opens something", () => {
    const s = { id: "s", title: "Playing", kind: "movie", tmdbId: 8, user: "a", pos: 0, dur: 10, paused: false, src: "plex", device: "TV", res: "1080p", bitrate: "1", codec: "h264", play: "direct" } as never;
    const view = render(<StreamItem s={s} person="a" />);
    expect(href("Playing")).toBe("/library/movie/8");
    view.rerender(<StreamItem s={s} person="a" href="/streams?stream=s" />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("are on downloads, a film by its TMDB id and a series by its TVDB id", () => {
    const item = { key: "k", serviceId: "radarr" as const, queueIds: [1], title: "Film", release: "R", tmdbId: 9, pct: 1, sizeBytes: 1, leftBytes: 1, state: "downloading" as const };
    render(
      <ul>
        <DownloadRow item={item} phone={false} />
        <StuckCard item={{ ...item, key: "s", serviceId: "s5", title: "Show", tmdbId: undefined, tvdbId: 700, state: "attention" }} phone />
      </ul>,
    );
    expect(href("Film")).toBe("/library/movie/9");
    expect(href("Show")).toBe("/library/series/700");
  });
});
