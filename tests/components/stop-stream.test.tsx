// "Stop this stream": who sees it, what the dialog says and what it sends.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { NO_LEVELS } from "@/lib/auth/sections";
import type { NowPlaying } from "@/lib/types";

const state = vi.hoisted(() => ({ phone: false, query: "", levels: {} as object, data: {} as Record<string, unknown> }));
const mocks = vi.hoisted(() => ({ stopStream: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.query) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => state.phone }));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ levels: state.levels, role: "user", user: { id: "me" }, setModalOpen: vi.fn() }),
}));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => state.data, useSnapshot: (pick: (s: unknown) => unknown) => pick(state.data), useRefresh: () => mocks.refresh, useSnapshotTime: () => Date.now() }));
vi.mock("@/app/(portal)/streams/actions", () => ({ stopStream: mocks.stopStream }));
vi.mock("@/app/(portal)/admin/actions", () => ({}));

import { Streams } from "@/components/views/Streams";
import { setStreamDetails } from "@/components/streams/useDetailsSwitch";

const base = { user: "ada@x", src: "plex", device: "TV", res: "4k", play: "direct", bitrate: "18.0", codec: "HEVC", pos: 0.5, dur: 100, paused: false };
const film = { ...base, id: "tt-1", title: "Dune", kind: "movie", year: 2021, canStop: true, playbackId: "abc" } as NowPlaying;
const book = { ...base, id: "abs-1", title: "A Book", kind: "track", src: "audiobookshelf" } as NowPlaying;
const flush = () => act(async () => {});
const open = () => fireEvent.click(screen.getByRole("button", { name: "Stop this stream: Dune, ada" }));
const confirm = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Stop the stream" }));
  await flush();
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  setStreamDetails(true);
  state.phone = false;
  state.query = "";
  state.levels = { ...NO_LEVELS, streams: "read", system: "write" };
  state.data = { nowPlaying: [film, book], users: [], bandwidth: null };
  mocks.stopStream.mockResolvedValue({ ok: true, message: "The stream was stopped." });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ history: [] }) })));
});

describe("desktop", () => {
  it("offers the button only for streams that can be stopped, with the details", async () => {
    render(<Streams />);
    await flush();
    expect(screen.getAllByRole("button", { name: /^Stop this stream/ })).toHaveLength(1);
    act(() => setStreamDetails(false));
    expect(screen.queryByRole("button", { name: /^Stop this stream/ })).toBeNull();
  });

  it("has no button without `system` write", async () => {
    state.levels = { ...NO_LEVELS, streams: "write", system: "read" };
    render(<Streams />);
    await flush();
    expect(screen.queryByRole("button", { name: /^Stop this stream/ })).toBeNull();
  });

  it("confirms with person, title and a filled in message, and keeps the answer once the stream is gone", async () => {
    const view = render(<Streams />);
    await flush();
    open();
    const dialog = screen.getByRole("dialog", { name: "Stop this stream?" });
    expect(dialog.textContent).toContain("ada is watching Dune Movie, 2021");
    expect(within(dialog).getByRole("textbox", { name: "Message" })).toHaveValue("The server needs a short break.");
    await confirm();
    expect(mocks.stopStream).toHaveBeenCalledWith("tt-1", { user: "ada@x", title: "Dune", ep: undefined, season: undefined, episode: undefined, playbackId: "abc" }, "The server needs a short break.");
    expect(mocks.refresh).toHaveBeenCalled();
    state.data = { ...state.data, nowPlaying: [] };
    view.rerender(<Streams />);
    expect(screen.getByRole("status")).toHaveTextContent("The stream was stopped.");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends what was confirmed, with the changed message, though the list moved on", async () => {
    const view = render(<Streams />);
    await flush();
    open();
    state.data = { ...state.data, nowPlaying: [{ ...film, title: "Salt" }] };
    view.rerender(<Streams />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
    await confirm();
    expect(mocks.stopStream).toHaveBeenCalledWith("tt-1", expect.objectContaining({ title: "Dune" }), "");
  });

  it.each([
    [() => mocks.stopStream.mockResolvedValue({ ok: false, message: "Plex needs a Plex Pass to stop a stream." }), "Plex needs a Plex Pass to stop a stream."],
    [() => mocks.stopStream.mockRejectedValue(new Error("offline")), "The stream could not be stopped. Please try again."],
  ])("shows why it failed and lets one try again", async (fail, text) => {
    fail();
    render(<Streams />);
    await flush();
    open();
    await confirm();
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(screen.getByRole("button", { name: "Stop the stream" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Keep playing" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("phone", () => {
  beforeEach(() => { state.phone = true; state.query = "stream=tt-1"; });

  it("opens a bottom sheet from the page of the stream, which stays after it ended", async () => {
    const view = render(<Streams />);
    open();
    expect(screen.getByRole("dialog").className).toContain("aerie-sheet-card");
    await confirm();
    state.data = { ...state.data, nowPlaying: [] };
    view.rerender(<Streams />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("This stream has ended.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Stop this stream/ })).toBeNull();
  });

  it("has no button for a stream that can't be stopped", () => {
    state.query = "stream=abs-1";
    render(<Streams />);
    expect(screen.queryByRole("button", { name: /^Stop this stream/ })).toBeNull();
  });
});
