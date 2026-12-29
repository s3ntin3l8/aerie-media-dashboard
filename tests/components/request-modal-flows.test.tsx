import { describe, it, expect, vi, beforeEach } from "vitest";
import { levelsFor } from "../levels";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import type { DiscoverItem, MediaRequest } from "@/lib/types";

vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => ({ users: [{ id: "u1", name: "Me" }], services: [] }),
  useRefresh: () => vi.fn(),
}));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ levels: levelsFor("admin"), user: { id: "u1" }, setModalOpen: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/(portal)/requests/actions", () => ({
  getMediaDetail: vi.fn().mockResolvedValue({}),
}));

import { RequestModal } from "@/components/modals/RequestModal";

const movie = (state: DiscoverItem["state"] = null): DiscoverItem => ({
  id: "603", title: "Dune", kind: "movie", year: 2021, rating: 8, state, overview: "Spice.",
});
const series = (state: DiscoverItem["state"] = null): DiscoverItem => ({
  id: "1399", title: "Thrones", kind: "series", year: 2011, rating: 9, state, overview: "Dragons.", seasons: 3,
});

const request = (over: Partial<MediaRequest> = {}): MediaRequest => ({
  id: "os-1", title: "Dune", kind: "movie", year: 2021, user: "u1",
  status: "pending", requested: "1 Jan", overview: "Spice.", ...over,
});

const noop = vi.fn();

beforeEach(() => vi.clearAllMocks());

describe("RequestModal — review actions", () => {
  it("approve calls onAct with the approve verdict and shows the approved panel", async () => {
    const onAct = vi.fn();
    render(<RequestModal open mode="review" request={request({ status: "pending", mediaOverseerrId: 42 })} onClose={noop} onAct={onAct} />);

    await screen.findByRole("heading", { name: "Review request" });
    fireEvent.click(screen.getByRole("button", { name: /Approve/ }));

    expect(onAct).toHaveBeenCalledWith("os-1", "approve", undefined, 42);
    expect(await screen.findByRole("heading", { name: "Request approved" })).toBeInTheDocument();
  });

  it("decline passes the typed note to onAct", async () => {
    const onAct = vi.fn();
    render(<RequestModal open mode="review" request={request({ status: "pending" })} onClose={noop} onAct={onAct} />);

    await screen.findByRole("heading", { name: "Review request" });
    const note = screen.getByPlaceholderText(/Add a comment to the request/);
    fireEvent.change(note, { target: { value: "Not now" } });
    fireEvent.click(screen.getByRole("button", { name: /Decline/ }));

    expect(onAct).toHaveBeenCalledWith("os-1", "decline", "Not now", undefined);
    expect(await screen.findByRole("heading", { name: "Request declined" })).toBeInTheDocument();
  });
});

describe("RequestModal — closed", () => {
  it("renders no modal content when closed", () => {
    render(<RequestModal open={false} mode="detail" item={movie(null)} onClose={noop} onAct={noop} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("RequestModal — a look at a title", () => {
  it("shows its details with only a way to close", async () => {
    await act(async () => void render(<RequestModal open mode="detail" item={movie(null)} onClose={noop} onAct={noop} />));
    expect(screen.getByRole("heading", { name: "Details" })).toBeInTheDocument();
    expect(screen.getByText("Spice.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ask|Submit|Approve/ })).toBeNull();
  });

  it("says a partly available series is partly available, not available", async () => {
    await act(async () => void render(<RequestModal open mode="detail" item={series("partial")} onClose={noop} onAct={noop} />));
    expect(screen.getByRole("heading", { name: "Partly available" })).toBeInTheDocument();
    expect(screen.queryByText("Available")).not.toBeInTheDocument();
  });
});
