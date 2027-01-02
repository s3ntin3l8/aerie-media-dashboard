// "Leaving soon": the row on Discover, a title's page, the Requests page and "Please keep".
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";

const keepTitle = vi.hoisted(() => vi.fn());
const reloadIfStale = vi.hoisted(() => vi.fn());
vi.mock("@/app/(portal)/library/leaving-actions", () => ({ keepTitle }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ role: "admin", realRole: "admin" }) }));
vi.mock("@/lib/reloadIfStale", () => ({ reloadIfStale }));
vi.mock("@/components/title/TitleLink", () => ({ TitleLink: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));

import { LeavingRequests } from "@/components/leaving/LeavingRequests";
import { LeavingRow } from "@/components/leaving/LeavingRow";
import { TitleLeaving } from "@/components/leaving/TitleLeaving";
import type { LeavingItem, LeavingList } from "@/lib/media/leavingTypes";
import type { TitleDetail } from "@/lib/media/titleTypes";

const film: LeavingItem = { kind: "movie", externalId: 100, tmdbId: 100, title: "Winter Signal", year: 2019, until: "2027-01-08T10:00:00Z" };
const show: LeavingItem = { kind: "series", externalId: 2000, title: "Old Show", until: "2027-01-12T10:00:00Z", askedAt: "2024-05-01T00:00:00Z" };
let list: LeavingList;
let status: number;
const fetchMock = vi.fn(async () => (status === 200 ? Response.json(list) : new Response(null, { status })));
const detail = { kind: "movie", tmdbId: 100, library: {} } as unknown as TitleDetail;

beforeEach(() => {
  list = { items: [film, show], keepLeft: 3 };
  status = 200;
  keepTitle.mockReset().mockResolvedValue({ ok: true, until: "2027-12-31T00:00:00Z", left: 2 });
  reloadIfStale.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LeavingRow", () => {
  it("shows the titles and until when, and nothing else", async () => {
    render(<LeavingRow />);
    expect(await screen.findByText("Winter Signal")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Leaving soon" })).toBeInTheDocument();
    expect(screen.getByText("Until 8 January")).toBeInTheDocument();
    expect(screen.getByText("Until 12 January")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("isn't there when nothing is leaving, or when it can't be read", async () => {
    list = { items: [] };
    const empty = render(<LeavingRow />);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(empty.container).toBeEmptyDOMElement();
    status = 502;
    const failed = render(<LeavingRow />);
    expect(failed.container).toBeEmptyDOMElement();
  });
});

describe("TitleLeaving", () => {
  it("says so and keeps the title, then says until when and how many are left", async () => {
    render(<TitleLeaving title={detail} />);
    expect(await screen.findByText("Leaving soon. Could leave after 8 January.")).toBeInTheDocument();
    expect(screen.getByText("You can keep 3 more titles.")).toBeInTheDocument();
    list = { items: [] };
    fireEvent.click(screen.getByRole("button", { name: "Please keep this: Winter Signal" }));
    expect(await screen.findByText("It stays until at least 31 December 2027. You can keep 2 more titles.")).toBeInTheDocument();
    expect(keepTitle).toHaveBeenCalledWith({ kind: "movie", externalId: 100 });
    await vi.waitFor(() => expect(screen.queryByRole("button")).toBeNull());
  });

  it("has no button for someone who may not ask, and none that works at the limit", async () => {
    list = { items: [film] };
    render(<TitleLeaving title={detail} />);
    await screen.findByText(/Could leave after/);
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    list = { items: [film], keepLeft: 0 };
    render(<TitleLeaving title={detail} />);
    expect(await screen.findByRole("button")).toBeDisabled();
    expect(screen.getByText("You are keeping 10 titles, which is all you can.")).toBeInTheDocument();
  });

  it("is empty for a title that isn't on the list", async () => {
    const { container } = render(<TitleLeaving title={{ ...detail, tmdbId: 5 }} />);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("says why it didn't work", async () => {
    keepTitle.mockRejectedValue(new Error("gone"));
    render(<TitleLeaving title={detail} />);
    fireEvent.click(await screen.findByRole("button"));
    expect(await screen.findByText(/No answer came back/)).toBeInTheDocument();
    expect(reloadIfStale).toHaveBeenCalled();
  });
});

describe("LeavingRequests", () => {
  it("lists the person's own, with when they asked, and keeps one", async () => {
    const onKept = vi.fn();
    render(<LeavingRequests data={{ items: [show, film], keepLeft: 1 }} onKept={onKept} />);
    expect(screen.getByText(/You asked for it in 2024/)).toBeInTheDocument();
    expect(screen.getByText("You can keep 1 more title.")).toBeInTheDocument();
    keepTitle.mockResolvedValue({ ok: false, message: "This title is no longer on the list." });
    fireEvent.click(screen.getByRole("button", { name: "Please keep it: Old Show" }));
    expect(await screen.findByText("This title is no longer on the list.")).toBeInTheDocument();
    expect(onKept).toHaveBeenCalled();
  });

  it("renders nothing without titles", () => {
    const { container } = render(<LeavingRequests data={null} onKept={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
