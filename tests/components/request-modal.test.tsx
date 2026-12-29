import { describe, it, expect, vi } from "vitest";
import { levelsFor } from "../levels";
import { render, screen } from "@testing-library/react";
import React from "react";
import type { DiscoverItem } from "@/lib/types";

vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => ({ users: [{ id: "u1", name: "Me" }], services: [] }),
  useRefresh: () => vi.fn(),
}));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ levels: levelsFor("admin"), user: { id: "u1" }, setModalOpen: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/(portal)/requests/actions", () => ({
  getQualityProfiles: vi.fn().mockResolvedValue([]),
  getMediaDetail: vi.fn().mockResolvedValue({}),
}));

import { RequestModal } from "@/components/modals/RequestModal";

const movie = (state: DiscoverItem["state"]): DiscoverItem => ({
  id: "603",
  title: "Dune",
  kind: "movie",
  year: 2021,
  rating: 8,
  state,
  overview: "Spice.",
});

const noop = vi.fn();
const look = (item: DiscoverItem) => render(<RequestModal item={item} onClose={noop} />);

describe("RequestModal — a look at a title", () => {
  it.each([
    ["available", "Available"],
    ["pending", "Requested"],
    [null, "Details"],
  ] as const)("heads a %s title '%s' and offers only to close", async (state, heading) => {
    look(movie(state));
    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.getByText("Spice.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ask|Submit|Approve|Decline/ })).toBeNull();
  });

  it("says a partly available series is partly available, not available", async () => {
    look({ ...movie("partial"), kind: "series", title: "Thrones" });
    expect(await screen.findByRole("heading", { name: "Partly available" })).toBeInTheDocument();
    expect(screen.queryByText("Available")).not.toBeInTheDocument();
  });

  it("offers to watch it when there is a link", async () => {
    look({ ...movie("available"), plexUrl: "https://app.plex.tv/x" });
    expect(await screen.findByRole("link", { name: /Watch on Plex/ })).toBeInTheDocument();
  });
});
