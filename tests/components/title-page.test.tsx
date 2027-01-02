// The title page: what friends and library managers see, the states, both layouts and seasons.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { TitleDetail } from "@/lib/media/titleTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels, phone: false }));
const push = vi.hoisted(() => vi.fn());
const data = vi.hoisted(() => ({
  services: ["plex", "radarr", "sonarr"].map((id) => ({ id, active: true, embeddable: false, scheme: "https", host: `${id}.x` })),
}));
vi.mock("@/app/(portal)/library/leaving-actions", () => ({ keepTitle: vi.fn() }));
// "Leaving soon" reads its own list; tests/components/leaving.test.tsx covers it.
vi.mock("@/components/leaving/useLeaving", () => ({ useLeaving: () => ({ data: null, reload: () => {} }) }));
vi.mock("@/app/(portal)/library/actions", () => ({ setMonitored: vi.fn(), startSearch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useSnapshot: (pick: (s: unknown) => unknown) => pick(data) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));
// Covered in subtitles.test.tsx; they read from their own route.
vi.mock("@/components/title/Subtitles", () => ({ MovieSubtitles: () => null, EpisodeSubtitles: () => null, SeasonSubtitles: () => null }));
// It reads a route of its own (tests/components/because.test.tsx); here only its place counts.
vi.mock("@/components/title/Similar", () => ({ Similar: ({ kind, id }: { kind: string; id: number }) => <div data-testid="similar">{`${kind}-${id}`}</div> }));
vi.mock("@/components/requests/RequestDialog", () => ({
  RequestDialog: ({ target, onSent, onClose }: { target: { tmdbId: number }; onSent: (r: unknown) => void; onClose: () => void }) => (
    <div role="dialog" aria-label="request">
      <span>asking {target.tmdbId}</span>
      <button onClick={() => onSent({ ok: false })}>fail</button>
      <button onClick={() => onSent({ ok: true })}>send</button>
      <button onClick={onClose}>close</button>
    </div>
  ),
}));

import { originFor } from "@/lib/embed/origin";
import { TitlePage } from "@/components/views/TitlePage";
import { useTitlePage } from "@/components/title/TitleContext";

const movie = (over: Partial<TitleDetail> = {}): TitleDetail => ({
  kind: "movie", tmdbId: 9104, title: "Night Tram", year: 2025, runtime: 118, overview: "Strangers.", genres: ["Drama"], studio: "Rail",
  background: "/api/artwork?svc=s6&kind=backdrop", releaseDates: { digital: "2025-10-02" }, serviceId: "radarr",
  library: { monitored: true, qualityProfile: "UHD", sizeBytes: 2 * 1024 ** 3, state: "available", file: { quality: "WEBDL-2160p", resolution: "2160p", dynamicRange: "HDR10", sound: "EAC3 5.1", audioLanguages: ["English", "German"], subtitles: ["French"], release: "Night.Tram.DEMO" } },
  libraryKnown: true, request: { status: "available", requestedBy: "Cleo", requestedAt: "2026-01-02T10:00:00Z", own: false },
  history: [{ id: 1, event: "imported", when: "2026-01-02T10:00:00Z", quality: "4K", indexer: "Northgate", release: "R" }], unavailable: [], incomplete: false,
  links: { plexUrl: "https://app.plex.tv/x", arrDeepPath: "/movie/night-tram" },
  ...over,
});
const show = (over: Partial<TitleDetail> = {}): TitleDetail =>
  movie({
    kind: "series", tvdbId: 79201, title: "Harbour", studio: undefined, network: "Arctic", serviceId: "sonarr", history: [], request: null,
    library: { monitored: true, sizeBytes: 1, state: "partial", file: { audioLanguages: [], subtitles: [] }, seasons: [
      { number: 0, monitored: false, episodeFileCount: 0, episodeCount: 0, totalEpisodeCount: 1, sizeBytes: 0 },
      { number: 1, monitored: true, episodeFileCount: 8, episodeCount: 8, totalEpisodeCount: 8, sizeBytes: 1024 ** 3 },
      { number: 2, monitored: false, episodeFileCount: 2, episodeCount: 2, totalEpisodeCount: 4, sizeBytes: 0 },
    ] },
    links: {},
    ...over,
  });

let answer: TitleDetail | number = movie();
let episodes: unknown = { ok: true, episodes: [] };
const fetchMock = vi.fn(async (url: string) => {
  if (url.startsWith("/api/media/episodes")) return typeof episodes === "number" ? new Response("", { status: episodes }) : Response.json(episodes);
  return typeof answer === "number" ? new Response("", { status: answer }) : Response.json(answer);
});
const reads = () => fetchMock.mock.calls.filter(([url]) => !url.startsWith("/api/media/episodes")).length;

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, library: "read", requests: "write" };
  viewer.phone = false;
  answer = movie();
  episodes = { ok: true, episodes: [] };
  fetchMock.mockClear();
  push.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});

async function show_(kind: "movie" | "series" = "movie") {
  const view = render(<TitlePage kind={kind} id={kind === "movie" ? 9104 : 79201} />);
  await act(async () => {});
  return view;
}
const write = () => (viewer.levels = ADMIN_LEVELS);

describe("TitlePage for a friend", () => {
  it("says what it is, that it is ready, and where to watch", async () => {
    const { container } = await show_();
    expect(screen.getByRole("heading", { level: 1, name: "Night Tram" })).toBeInTheDocument();
    expect(screen.getByText("Movie, 2025, 1 h 58 min")).toBeInTheDocument();
    expect(screen.getByText("Ready to watch in 4K")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Watch on Plex/ })).toHaveAttribute("href", "https://app.plex.tv/x");
    expect(screen.getByRole("link", { name: /Back/ })).toHaveAttribute("href", "/library");
    expect(screen.queryByRole("button", { name: /Radarr|Request/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Seasons" })).toBeNull();
    expect(container.querySelector("img.title-hero-image")).toHaveAttribute("src", movie().background);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/media/movie/9104");
  });

  it("has a plain background without a picture, or when it fails", async () => {
    const { container } = await show_();
    fireEvent.error(container.querySelector("img.title-hero-image")!);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".title-hero--plain")).not.toBeNull();
  });

  it("offers Request for a title that isn't here, and reads it again once sent", async () => {
    answer = movie({ library: null, request: null, links: {}, background: undefined });
    await show_();
    expect(screen.getByText("Not here yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Request/ }));
    expect(screen.getByText("asking 9104")).toBeInTheDocument();
    fireEvent.click(screen.getByText("fail"));
    expect(reads()).toBe(1);
    await act(async () => void fireEvent.click(screen.getByText("send")));
    expect(reads()).toBe(2);
    fireEvent.click(screen.getByText("close"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers no Request without `requests` write", async () => {
    viewer.levels = { ...NO_LEVELS, library: "read" };
    answer = movie({ library: null, request: null, links: {} });
    await show_();
    expect(screen.queryByRole("button", { name: /Request/ })).toBeNull();
  });

  it("shows a running download", async () => {
    answer = movie({ library: { monitored: true, sizeBytes: 0, state: "downloading", file: null, download: { state: "downloading", pct: 64.2, etaSec: 840, sizeBytes: 5 } }, request: null, links: { plexUrl: "https://app.plex.tv/x" } });
    await show_();
    expect(screen.getByText("On its way, 14 minutes left")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Download progress" })).toHaveAttribute("aria-valuenow", "64");
    expect(screen.getByText("14 minutes left")).toBeInTheDocument();
    // Nothing to watch yet.
    expect(screen.queryByRole("link", { name: /Watch/ })).toBeNull();
  });

  it("names no service when something didn't answer", async () => {
    answer = movie({ incomplete: true, unavailable: [], libraryKnown: false, library: null, request: null });
    await show_();
    expect(screen.getByText(/Some details are missing right now/)).toBeInTheDocument();
    expect(screen.getByText("We can’t check the library right now")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Request/ })).toBeNull();
  });
});

describe("TitlePage file and details for a friend", () => {
  // As the server answers someone without `library` write (lib/media/titleViewer.ts).
  const forFriend = (over: Partial<TitleDetail> = {}) => {
    const full = movie();
    const { release: _release, ...file } = full.library!.file!;
    const { qualityProfile: _profile, ...library } = full.library!;
    return movie({ library: { ...library, file }, history: [], request: null, links: {}, ...over });
  };

  it("shows both, without the release, profile, monitoring or history", async () => {
    answer = forFriend();
    await show_();
    const file = screen.getByRole("region", { name: "File" });
    for (const text of ["WEBDL-2160p", "4K HDR10", "2.0 GB", "EAC3 5.1", "English, German", "French"]) expect(within(file).getByText(text)).toBeInTheDocument();
    for (const label of ["Quality profile", "Release"]) expect(within(file).queryByText(label)).toBeNull();
    expect(within(file).queryByText(/monitored/i)).toBeNull();
    const details = screen.getByRole("region", { name: "Details" });
    expect(within(details).getByText("Drama")).toBeInTheDocument();
    expect(within(details).queryByText("Requested by")).toBeNull();
    expect(screen.queryByRole("heading", { name: "What happened" })).toBeNull();
  });

  it.each(["missing", "unmonitored"] as const)("shows no File heading for a %s title without a file", async (state) => {
    answer = forFriend({ library: { monitored: false, sizeBytes: 0, state, file: null } });
    await show_();
    expect(screen.queryByRole("heading", { name: "File" })).toBeNull();
  });

  it("leaves out a section without rows, heading included", async () => {
    answer = forFriend({ library: null, releaseDates: {}, studio: undefined, genres: [] });
    const { container } = await show_();
    for (const name of ["File", "Details"]) expect(screen.queryByRole("heading", { name })).toBeNull();
    expect(container.querySelector(".title-columns")).toBeNull();
  });
});

describe("TitlePage genres", () => {
  it("links each to the library narrowed to it, in one spelling", async () => {
    answer = movie({ genres: ["Science Fiction", "Drama"] });
    render(<TitlePage kind="movie" id={9104} />);
    expect(await screen.findByRole("link", { name: "Sci-Fi" })).toHaveAttribute("href", "/library?genre=sci-fi");
    expect(screen.getByRole("link", { name: "Drama" })).toHaveAttribute("href", "/library?genre=drama");
  });
});

describe("TitlePage with `library` write", () => {
  it("adds the file, who asked, the history the server sent (admins only) and Open in Radarr", async () => {
    write();
    await show_();
    const file = screen.getByRole("region", { name: "File" });
    for (const text of ["WEBDL-2160p", "4K HDR10", "2.0 GB", "EAC3 5.1", "English, German", "French", "UHD", "Monitored", "Night.Tram.DEMO"]) expect(within(file).getByText(text)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Details" })).getByText("Cleo, 2 January 2026")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "What happened" })).getByText("Added to the library")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Open in Radarr/ }));
    expect(push).toHaveBeenCalledWith("/s/radarr?at=%2Fmovie%2Fnight-tram");
    // Radarr's "Back" will name the title.
    expect(originFor("radarr")?.label).toBe(movie().title);
  });

  it("names the service that didn't answer", async () => {
    write();
    answer = movie({ incomplete: true, unavailable: ["Radarr", "Overseerr"], links: {} });
    await show_();
    expect(screen.getByText(/Radarr and Overseerr didn’t respond/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Radarr/ })).toBeNull();
  });

  it("keeps the monitoring switch for a title without any file rows", async () => {
    write();
    answer = movie({ library: { monitored: false, sizeBytes: 0, state: "unmonitored", file: null } });
    await show_();
    expect(within(screen.getByRole("region", { name: "File" })).getByText("Not monitored")).toBeInTheDocument();
  });

  it("shows the running download with the file", async () => {
    write();
    answer = movie({ library: { monitored: false, sizeBytes: 0, state: "downloading", file: null, download: { state: "downloading", pct: 1, sizeBytes: 1024 ** 3, quality: "WEBDL-2160p" } } });
    await show_();
    expect(screen.getByText("WEBDL-2160p, 1.0 GB")).toBeInTheDocument();
    expect(screen.getByText("Not monitored")).toBeInTheDocument();
  });
});

describe("TitlePage seasons", () => {
  it("lists them newest first and reads a season's episodes when opened", async () => {
    answer = show();
    episodes = { ok: true, episodes: [
      { season: 2, episode: 1, title: "First", airDate: "2020-01-01T00:00:00Z", hasFile: true, monitored: false },
      { season: 2, episode: 2, airDate: "2020-01-08T00:00:00Z", hasFile: false, monitored: false },
      { season: 2, episode: 3, title: "Later", airDate: "2999-01-01T00:00:00Z", hasFile: false, monitored: false },
    ] };
    await show_("series");
    expect(screen.getByText("Series, 2025, 2 seasons")).toBeInTheDocument();
    const buttons = within(screen.getByRole("region", { name: "Seasons" })).getAllByRole("button");
    expect(buttons.map((b) => b.querySelector(".title-season-name")!.textContent)).toEqual(["Season 2", "Season 1", "Specials"]);
    expect(buttons[0]).toHaveAttribute("aria-expanded", "false");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => void fireEvent.click(buttons[0]));
    expect(fetchMock.mock.calls[1][0]).toBe("/api/media/episodes?seriesId=79201&season=2");
    const list = screen.getByRole("list", { name: "Episodes of Season 2" });
    expect(within(list).getByText("First")).toBeInTheDocument();
    expect(within(list).getByText("Episode 2")).toBeInTheDocument();
    expect(within(list).getByText("Ready to watch")).toBeInTheDocument();
    expect(within(list).getByText("Not here")).toBeInTheDocument();
    expect(within(list).getByText("Not out yet")).toBeInTheDocument();
    // A friend reads the sizes but no monitoring.
    expect(buttons[1]).toHaveTextContent("8 episodes, 1.0 GB");
    expect(screen.queryByText(/Not monitored/)).toBeNull();
    await act(async () => void fireEvent.click(buttons[0]));
    expect(screen.queryByRole("list", { name: "Episodes of Season 2" })).toBeNull();
  });

  it("tells a manager what is monitored and how big a season is", async () => {
    write();
    answer = show();
    episodes = { ok: true, episodes: [{ season: 1, episode: 1, hasFile: false, monitored: false }] };
    await show_("series");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Season 1/ })));
    expect(screen.getByRole("button", { name: /Season 1/ })).toHaveTextContent("8 episodes, 1.0 GB");
    expect(screen.getByRole("button", { name: /Season 2/ })).toHaveTextContent("Not monitored");
    expect(within(screen.getByRole("list", { name: "Episodes of Season 1" })).getByText("Not monitored")).toBeInTheDocument();
  });

  it.each([
    ["an answer that isn't ok", { ok: false, episodes: [] }, "The episodes can’t be shown right now."],
    ["a failed read", 500, "The episodes can’t be shown right now."],
    ["an empty season", { ok: true, episodes: [] }, "No episodes are listed yet."],
  ])("says so for %s", async (_name, reply, text) => {
    answer = show();
    episodes = reply;
    await show_("series");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Season 1/ })));
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("says so when the episodes can't be fetched at all", async () => {
    answer = show();
    await show_("series");
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Season 1/ })));
    expect(screen.getByText("The episodes can’t be shown right now.")).toBeInTheDocument();
  });
});

describe("TitlePage layouts", () => {
  it("has the actions under the overview on a desktop", async () => {
    const { container } = await show_();
    expect(container.querySelector(".title-hero .title-actions")).not.toBeNull();
    expect(container.querySelector(".title-footer")).toBeNull();
  });

  it.each([false, true])("ends with more like this (phone: %s), by the page's own id", async (phone) => {
    viewer.phone = phone;
    answer = show();
    const { container } = await show_("series");
    expect(container.querySelector(".title-body")!.lastElementChild).toHaveTextContent("series-79201");
  });

  const buttons = (container: HTMLElement, at: string) =>
    [...container.querySelectorAll(`${at} .title-action`)].map((b) => b.textContent!.replace(/^\S+ /, ""));

  it.each<[string, Partial<SectionLevels>, Partial<TitleDetail>, string[], string[]]>([
    ["Watch for a friend", { library: "read" }, {}, ["Watch on Plex"], ["Something’s wrong"]],
    ["Watch, with the rest in the page", { library: "write" }, {}, ["Watch on Plex"], ["Choose a release", "Search automatically", "Something’s wrong", "Open in Radarr"]],
    ["Request", { library: "read" }, { library: null, request: null, links: {} }, ["Request"], []],
    ["the release choice where there is nothing to watch or request", { library: "write" }, { library: { ...movie().library!, state: "missing", file: null } }, ["Choose a release"], ["Search automatically", "Open in Radarr"]],
    ["nothing at all", { library: "read" }, { library: { ...movie().library!, state: "missing", file: null } }, [], []],
  ])("keeps only the main action at the bottom on a phone: %s", async (_name, levels, over, bottom, page) => {
    viewer.phone = true;
    viewer.levels = { ...NO_LEVELS, requests: "write", ...levels };
    answer = movie(over);
    const { container } = await show_();
    expect(buttons(container, ".title-footer")).toEqual(bottom);
    expect(buttons(container, ".title-hero")).toEqual(page);
    // Empty ones are hidden by the styles.
    expect(container.querySelector(".title-footer .title-actions")!.childNodes.length > 0).toBe(bottom.length > 0);
    if (page.length) expect(container.querySelector(".title-overview")!.nextElementSibling).toHaveClass("title-actions");
  });
});

describe("TitlePage reads", () => {
  it("says when there is no such title", async () => {
    answer = 404;
    await show_();
    expect(screen.getByRole("heading", { name: "We can’t find that title." })).toBeInTheDocument();
  });

  it("can be tried again after a failure", async () => {
    answer = 500;
    await show_();
    expect(screen.getByRole("heading", { name: "This title can’t be shown right now." })).toBeInTheDocument();
    answer = movie();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Try again/ })));
    expect(screen.getByRole("heading", { level: 1, name: "Night Tram" })).toBeInTheDocument();
  });

  it("says loading first, and survives a lost connection", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    render(<TitlePage kind="movie" id={9104} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    await act(async () => {});
    expect(screen.getByRole("heading", { name: "This title can’t be shown right now." })).toBeInTheDocument();
  });

  it.each([
    ["while downloading", "downloading" as const, 5_000],
    ["otherwise", "available" as const, 30_000],
  ])("reads again %s, keeps what it has on a failure and pauses while hidden", async (_name, state, every) => {
    vi.useFakeTimers();
    answer = movie({ library: { monitored: true, sizeBytes: 0, state, file: null } });
    await show_();
    await act(async () => void vi.advanceTimersByTimeAsync(every - 100));
    expect(reads()).toBe(1);
    answer = 500;
    await act(async () => void vi.advanceTimersByTimeAsync(200));
    expect(reads()).toBe(2);
    expect(screen.getByRole("heading", { level: 1, name: "Night Tram" })).toBeInTheDocument();
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await act(async () => void vi.advanceTimersByTimeAsync(every));
    expect(screen.getByRole("heading", { level: 1, name: "Night Tram" })).toBeInTheDocument();
    const before = reads();
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await act(async () => void vi.advanceTimersByTimeAsync(every * 3));
    expect(reads()).toBe(before);
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    expect(reads()).toBe(before + 1);
  });

  it("gives its parts a way to reach the title", () => {
    const Outside = () => {
      useTitlePage();
      return null;
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Outside />)).toThrow("within a title page");
    vi.restoreAllMocks();
  });
});

describe("TitlePage — the tab's title", () => {
  beforeEach(() => {
    document.head.innerHTML = "<title>Library · AERIE</title>";
  });

  it("names the title once it has loaded, and is gone on the next page", async () => {
    const view = await show_();
    expect(document.title).toBe("Night Tram · AERIE");
    view.unmount();
    expect(document.title).toBe("Library · AERIE");
  });

  it("keeps the plain word for a title that can't be shown", async () => {
    answer = 404;
    await show_();
    expect(document.title).toBe("Library · AERIE");
  });
});

describe("TitlePage: trailer and cast", () => {
  const cast = Array.from({ length: 8 }, (_, i) => ({ name: `Person ${i} Last`, role: `Part ${i}` }));
  const full = () => movie({ trailer: "https://www.youtube.com/watch?v=abcdef", cast, by: ["Marit Solberg"] });

  it("links the trailer in a new tab, after the links into the apps", async () => {
    write();
    answer = full();
    const { container } = await show_();
    const link = screen.getByRole("link", { name: /Trailer/ });
    expect(link).toHaveAttribute("href", "https://www.youtube.com/watch?v=abcdef");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(container.querySelector(".title-actions")!.lastElementChild).toBe(link);
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("shows the cast before the file, with who directed it and initials without a picture", async () => {
    answer = full();
    await show_();
    const section = screen.getByRole("region", { name: "Cast" });
    expect(within(section).getByText("Directed by Marit Solberg")).toBeInTheDocument();
    expect(within(section).getAllByRole("listitem")).toHaveLength(8);
    expect(within(section).getByText("Part 3")).toBeInTheDocument();
    expect(within(section).getAllByText("PL")).toHaveLength(8);
    expect(within(section).queryByRole("button")).toBeNull();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.indexOf("Cast")).toBeLessThan(headings.indexOf("File"));
  });

  it("falls back to initials when a picture fails, and names a series' creators", async () => {
    answer = show({ cast: [{ name: "Runa Ostby", art: "/api/artwork?svc=s4&kind=profile&ref=x" }], by: ["A", "B"] });
    const { container } = await show_("series");
    expect(screen.getByText("Created by A and B")).toBeInTheDocument();
    fireEvent.error(container.querySelector(".title-cast img")!);
    expect(screen.getByText("RO")).toBeInTheDocument();
  });

  it("shows four on a phone until asked", async () => {
    viewer.phone = true;
    answer = full();
    await show_();
    const section = screen.getByRole("region", { name: "Cast" });
    expect(within(section).getAllByRole("listitem")).toHaveLength(4);
    const more = within(section).getByRole("button", { name: "Show all 8" });
    fireEvent.click(more);
    expect(within(section).getAllByRole("listitem")).toHaveLength(8);
    expect(more).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(more);
    expect(within(section).getAllByRole("listitem")).toHaveLength(4);
  });

  it("shows nothing for what is missing", async () => {
    await show_();
    expect(screen.queryByRole("link", { name: /Trailer/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Cast" })).toBeNull();
  });
});
