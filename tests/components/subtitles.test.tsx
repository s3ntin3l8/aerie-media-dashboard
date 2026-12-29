// The subtitles on a title page: what is shown to whom, the tap, and the states.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { SubtitleData } from "@/lib/media/subtitleTypes";
import type { TitleDetail, TitleSeason } from "@/lib/media/titleTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
const refresh = vi.hoisted(() => vi.fn());
const page = vi.hoisted(() => ({ version: 0 }));
const action = vi.hoisted(() => vi.fn());
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels }) }));
vi.mock("@/components/title/TitleContext", () => ({ useTitlePage: () => ({ refresh, version: page.version }) }));
vi.mock("@/app/(portal)/library/subtitle-actions", () => ({ getSubtitles: action }));

import { EpisodeSubtitles, MovieSubtitles, SeasonSubtitles } from "@/components/title/Subtitles";

const movie = { kind: "movie", tmdbId: 9104 } as TitleDetail;
const series = { kind: "series", tvdbId: 79201 } as TitleDetail;
const season = { number: 1, episodeFileCount: 2 } as TitleSeason;
const german = { key: "de", name: "German" };
const data = (over: Partial<SubtitleData> = {}): SubtitleData => ({
  configured: true,
  ok: true,
  items: [{ has: ["English"], missing: [german] }],
  searches: [],
  ...over,
});
const search = (state: SubtitleData["searches"][number]["state"], over = {}) => ({ ...german, state, ...over });

let answer: SubtitleData | number;
const fetchMock = vi.fn(async (_url: string) => (typeof answer === "number" ? new Response("", { status: answer }) : Response.json(answer)));
const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const button = () => screen.getByRole("button", { name: /Get subtitles in German|Looking/ });

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  viewer.levels = { ...NO_LEVELS, library: "write" };
  page.version = 0;
  answer = data();
  action.mockResolvedValue({ ok: true });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("a movie", () => {
  it("lists what is there and what is missing, with the button only for library write", async () => {
    const view = render(<MovieSubtitles title={movie} />);
    await tick();
    expect(screen.getByRole("heading", { name: "Subtitles" })).toBeTruthy();
    expect(screen.getByText("English")).toBeTruthy();
    expect(screen.getByText("German is missing")).toBeTruthy();
    expect(button().className).toContain("btn-tonal");
    viewer.levels = { ...NO_LEVELS, library: "read" };
    view.rerender(<MovieSubtitles title={{ ...movie }} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("asks nothing without library read, and shows nothing without Bazarr or a file", async () => {
    viewer.levels = NO_LEVELS;
    const view = render(<MovieSubtitles title={movie} />);
    await tick();
    expect(fetchMock).not.toHaveBeenCalled();
    view.unmount();
    viewer.levels = { ...NO_LEVELS, library: "read" };
    for (const empty of [data({ configured: false }), data({ items: [] })]) {
      answer = empty;
      const shown = render(<MovieSubtitles title={movie} />);
      await tick();
      expect(shown.container.textContent).toBe("");
      shown.unmount();
    }
  });

  it("says in plain words when Bazarr or the route doesn't answer", async () => {
    answer = data({ ok: false, down: "Bazarr", items: [] });
    const view = render(<MovieSubtitles title={movie} />);
    await tick();
    expect(screen.getByText("Bazarr didn’t respond, so subtitles can’t be checked.")).toBeTruthy();
    view.unmount();
    answer = 500;
    render(<MovieSubtitles title={movie} />);
    await tick();
    expect(screen.getByText("Subtitles can’t be checked right now.")).toBeTruthy();
  });

  it("sends the title and language, follows the search and reads the title again when found", async () => {
    render(<MovieSubtitles title={movie} />);
    await tick();
    answer = data({ searches: [search("searching")] });
    fireEvent.click(button());
    await tick();
    expect(action).toHaveBeenCalledWith({ kind: "movie", id: 9104, language: "de" });
    expect(screen.getByText("Looking for German subtitles…")).toBeTruthy();
    expect((button() as HTMLButtonElement).disabled).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
    answer = data({ items: [{ has: ["English", "German"], missing: [] }], searches: [search("found")] });
    await tick(3_000);
    expect(screen.getByText("German subtitles are here")).toBeTruthy();
    expect(refresh).toHaveBeenCalledTimes(1);
    const reads = fetchMock.mock.calls.length;
    await tick(10_000);
    expect(fetchMock.mock.calls.length).toBe(reads);
  });

  it("reads the title again when the search was over at once", async () => {
    render(<MovieSubtitles title={movie} />);
    await tick();
    answer = data({ items: [{ has: ["English", "German"], missing: [] }], searches: [search("found")] });
    fireEvent.click(button());
    await tick();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("picks up a search that was running when the page was opened, and keeps the list if a re-read fails", async () => {
    answer = data({ searches: [search("searching")] });
    render(<MovieSubtitles title={movie} />);
    await tick();
    expect((button() as HTMLButtonElement).disabled).toBe(true);
    answer = 502;
    await tick(3_000);
    expect(screen.getByText("English")).toBeTruthy();
    answer = data({ searches: [search("unsaved", { reason: "HTTP 409" })] });
    await tick(3_000);
    expect(screen.getByText("The subtitle file couldn’t be saved (HTTP 409)")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("shows why a tap was refused or failed", async () => {
    render(<MovieSubtitles title={movie} />);
    await tick();
    action.mockResolvedValueOnce({ ok: false, message: "That subtitle isn’t missing any more." });
    fireEvent.click(button());
    await tick();
    expect(screen.getByText("That subtitle isn’t missing any more.")).toBeTruthy();
    action.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(button());
    await tick();
    expect(screen.getByText("The search didn’t work. Please try again.")).toBeTruthy();
  });

  it("reads again when the title is read again", async () => {
    const view = render(<MovieSubtitles title={movie} />);
    await tick();
    page.version = 1;
    view.rerender(<MovieSubtitles title={{ ...movie }} />);
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("episodes", () => {
  const episode = (n: number, hasFile = true) => ({ season: 1, episode: n, hasFile });
  const rows = () => (
    <>
      <SeasonSubtitles title={series} season={season} />
      <EpisodeSubtitles title={series} episode={episode(1)} />
      <EpisodeSubtitles title={series} episode={episode(2)} />
      <EpisodeSubtitles title={series} episode={episode(3, false)} />
    </>
  );

  it("reads the season once and sends the episode", async () => {
    answer = data({ items: [{ episode: 1, has: [], missing: [] }, { episode: 2, has: ["English"], missing: [german] }] });
    render(rows());
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/media/subtitles?kind=series&id=79201&season=1");
    expect(screen.getByText("No subtitles yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Get subtitles in German for episode 2" }));
    await tick();
    expect(action).toHaveBeenCalledWith({ kind: "series", id: 79201, season: 1, episode: 2, language: "de" });
  });

  it("says once for the season when it can't be read, and nothing per episode", async () => {
    answer = data({ ok: false, items: [] });
    render(rows());
    await tick();
    expect(screen.getAllByText("Subtitles can’t be checked right now.")).toHaveLength(1);
  });

  it("shows nothing without Bazarr", async () => {
    answer = data({ configured: false, items: [] });
    const view = render(rows());
    await tick();
    expect(view.container.textContent).toBe("");
  });
});
