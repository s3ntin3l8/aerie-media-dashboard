// Where a title's page offers "Choose a release", what it hands the dialog, and what follows a grab.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, act, within } from "@testing-library/react";
import { okRegion, render } from "../messages";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { TitleDetail } from "@/lib/media/titleTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels, phone: false }));
const actions = vi.hoisted(() => ({ setMonitored: vi.fn(), startSearch: vi.fn(), grabRelease: vi.fn() }));
const picker = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
vi.mock("@/app/(portal)/library/leaving-actions", () => ({ keepTitle: vi.fn() }));
// "Leaving soon" reads its own list; tests/components/leaving.test.tsx covers it.
vi.mock("@/components/leaving/useLeaving", () => ({ useLeaving: () => ({ data: null, reload: () => {} }) }));
vi.mock("@/app/(portal)/library/actions", () => actions);
vi.mock("@/app/(portal)/library/follow-actions", () => ({ getFollowStateAction: async () => null }));
vi.mock("@/components/title/Subtitles", () => ({ MovieSubtitles: () => null, EpisodeSubtitles: () => null, SeasonSubtitles: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/requests/RequestDialog", () => ({ RequestDialog: () => null }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ services: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ services: [] }) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));
vi.mock("@/components/modals/ReleasePicker", () => ({
  ReleasePicker: (props: Record<string, unknown> & { onGrabbed: () => void; onClose: () => void }) => {
    picker.props = props;
    return (
      <div role="dialog" aria-label="picker">
        <button onClick={props.onGrabbed}>grabbed</button>
        <button onClick={props.onClose}>shut</button>
      </div>
    );
  },
}));

import { TitlePage } from "@/components/views/TitlePage";
import { GRABBED, LOOK_AGAIN_MS } from "@/components/title/ReleaseProvider";

const file = { quality: "Bluray-1080p", sizeBytes: 5, sound: "DTS 5.1", score: 7, dynamicRange: "HDR10", audioLanguages: ["English", "German"], subtitles: [] };
const movie: TitleDetail = {
  kind: "movie", tmdbId: 9104, title: "Night Tram", year: 2025, genres: [], releaseDates: {}, serviceId: "radarr", libraryKnown: true,
  library: { monitored: true, sizeBytes: 5, state: "available", file }, request: null, history: [], unavailable: [], incomplete: false, links: {},
};
const series: TitleDetail = {
  ...movie, kind: "series", tvdbId: 79201, title: "Harbour", serviceId: "sonarr",
  library: { ...movie.library!, file: null, seasons: [{ number: 2, monitored: true, episodeFileCount: 1, episodeCount: 1, totalEpisodeCount: 1, sizeBytes: 5 }] },
};
let title = movie;
const fetchMock = vi.fn(async (url: string) =>
  url.startsWith("/api/media/episodes")
    ? Response.json({ ok: true, episodes: [{ season: 2, episode: 3, title: "Low Water", hasFile: true, monitored: true, file }] })
    : Response.json(title),
);
const reads = () => fetchMock.mock.calls.filter(([u]) => u === "/api/media/movie/9104").length;
const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
async function show(t: TitleDetail = movie) {
  title = t;
  const view = render(<TitlePage kind={t.kind} id={t.kind === "movie" ? 9104 : 79201} />);
  await tick();
  return view;
}
const choose = async (name: string | RegExp = /Choose a release$/) => {
  await act(async () => void fireEvent.click(screen.getByRole("button", { name })));
  // The dialog's code is loaded on the first opening.
  await act(async () => void (await vi.dynamicImportSettled()));
};

beforeEach(() => {
  vi.useFakeTimers();
  viewer.levels = ADMIN_LEVELS;
  viewer.phone = false;
  picker.props = null;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Choose a release", () => {
  it("is only for `library` write and titles Radarr or Sonarr hold", async () => {
    viewer.levels = { ...NO_LEVELS, library: "read" };
    const view = await show();
    expect(screen.queryByRole("button", { name: /Choose a release$/ })).toBeNull();
    view.unmount();
    viewer.levels = ADMIN_LEVELS;
    await show({ ...movie, library: null });
    expect(screen.queryByRole("button", { name: /Choose a release$/ })).toBeNull();
  });

  it("opens for the movie with its current file", async () => {
    await show();
    await choose();
    expect(picker.props).toMatchObject({
      target: { kind: "movie", tmdbId: 9104 }, title: "Night Tram, 2025", grab: actions.grabRelease,
      current: { quality: "Bluray-1080p", sizeBytes: 5, sound: "DTS 5.1", score: 7, picture: "HDR10", languages: ["English", "German"] },
    });
    await act(async () => void fireEvent.click(screen.getByText("shut")));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is the main action on a phone when there is nothing to watch or ask for", async () => {
    viewer.phone = true;
    const { container } = await show();
    const footer = container.querySelector<HTMLElement>(".title-footer")!;
    expect(within(footer).getByRole("button", { name: /Choose a release$/ })).toHaveClass("btn-primary");
    expect(screen.getAllByRole("button", { name: /Choose a release$/ })).toHaveLength(1);
  });

  it("closes after a grab, says so, and reads the title again", async () => {
    await show();
    await choose();
    const before = reads();
    await act(async () => void fireEvent.click(screen.getByText("grabbed")));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(okRegion()).getByText(GRABBED)).toBeInTheDocument();
    await tick(LOOK_AGAIN_MS.at(-1)!);
    expect(reads()).toBe(before + LOOK_AGAIN_MS.length);
  });

  it("is on a season and each episode, with only what is known of that one", async () => {
    await show(series);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Season 2/ })));
    await tick();
    await choose();
    expect(picker.props).toMatchObject({
      target: { kind: "series", tvdbId: 79201, season: 2 }, title: "Harbour, Season 2",
      current: { quality: "Bluray-1080p", sizeBytes: 5, picture: "HDR10", languages: ["English", "German"], of: "1 of 1 episodes" },
    });
    await choose("Choose a release for episode 3");
    expect(picker.props).toMatchObject({
      target: { kind: "series", tvdbId: 79201, season: 2, episodes: [3] }, title: "Harbour, Season 2, episode 3: Low Water",
      current: { quality: "Bluray-1080p", score: 7, picture: "HDR10", languages: ["English", "German"] },
    });
  });
});
