import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ user: { id: "me" }, levels: viewer.levels, role: "user", realRole: "user" }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => refresh }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/requests/RequestDialog", () => ({
  RequestDialog: ({ target, onSent, onClose }: { target: { tmdbId: number }; onSent: (r: unknown) => void; onClose: () => void }) => (
    <div role="dialog" aria-label={`request ${target.tmdbId}`}>
      <button onClick={() => onSent({ ok: false })}>fail</button>
      <button onClick={() => onSent({ ok: true, autoApproved: false })}>send</button>
      <button onClick={onClose}>close</button>
    </div>
  ),
}));

import { Because } from "@/components/views/discover/Because";
import { Similar } from "@/components/title/Similar";

const item = { id: "5", title: "Fifth", kind: "movie", year: 2021, rating: 0, state: null, overview: "" };
let body: unknown;

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, library: "read", requests: "write" };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body))));
});
afterEach(() => vi.unstubAllGlobals());

describe("Because you watched", () => {
  it("names the watched title over its row", async () => {
    body = [{ title: "Own Film", items: [item] }];
    render(<Because sent={{}} onRequest={vi.fn()} />);
    expect(await screen.findByRole("region", { name: "Because you watched Own Film" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Request Fifth" })).toBeTruthy();
  });

  it("is absent without an answer", async () => {
    body = [];
    const { container } = render(<Because sent={{}} />);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/discover/because", expect.anything()));
    expect(container.innerHTML).toBe("");
  });
});

describe("More like this", () => {
  it("is read after the page, and remembers a request made here", async () => {
    body = [item];
    const { container } = render(<Similar kind="series" id={900} />);
    expect(container.innerHTML).toBe("");
    fireEvent.click(await screen.findByRole("button", { name: "Request Fifth" }));
    expect(fetch).toHaveBeenCalledWith("/api/media/series/900/similar", expect.anything());
    fireEvent.click(screen.getByText("fail"));
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("send"));
    fireEvent.click(screen.getByText("close"));
    expect(screen.getByText("On its way")).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers no Request without requests write", async () => {
    viewer.levels = { ...NO_LEVELS, library: "read" };
    body = [item];
    render(<Similar kind="movie" id={1} />);
    await screen.findByRole("region", { name: "More like this" });
    expect(screen.queryByRole("button", { name: "Request Fifth" })).toBeNull();
  });
});
