// What else the loading work changed: nothing is called empty before the first answer,
// a failure is told apart from it, and the open app breathes in one place.
import { render, screen, waitFor, fireEvent, renderHook } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: vi.fn(), modalOpen: false }) }));
vi.mock("@/components/DashboardIconImg", () => ({ DashboardIconImg: () => <img alt="" /> }));
vi.mock("@/components/hooks/useVisibleServices", () => ({
  useVisibleServices: () => [{ id: "sonarr", name: "Sonarr", icon: "tv", cat: "manage" }],
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ service: "sonarr" }) }));

import ServiceLoading from "@/app/(portal)/s/[service]/loading";
import FollowingLoading from "@/app/(portal)/following/loading";
import { AppLoading } from "@/components/AppLoading";
import { useLeaving } from "@/components/leaving/useLeaving";
import { IconPicker } from "@/components/modals/IconPicker";

const answers = (body: unknown, ok = true) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body })));
afterEach(() => vi.unstubAllGlobals());

describe("the app page", () => {
  it("shows the app's logo under the same name in both of its waits", () => {
    const { container, unmount } = render(<ServiceLoading />);
    expect(screen.getByText("Loading Sonarr…")).toBeInTheDocument();
    expect(container.querySelector(".app-loading .app-loading-logo")).not.toBeNull();
    const route = container.querySelector(".app-loading")!.outerHTML;
    unmount();
    const frame = render(<AppLoading service={{ id: "sonarr", name: "Sonarr", icon: "tv", cat: "manage" } as never} />);
    expect(frame.container.innerHTML).toBe(route);
  });
});

describe("the list of followed series", () => {
  it("stands under its heading while the page is read", async () => {
    render(<FollowingLoading />);
    expect(screen.getByRole("heading", { name: "Series you follow" })).toBeInTheDocument();
    expect(await screen.findByText("Loading the series you follow…")).toBeInTheDocument();
  });
});

describe("useLeaving", () => {
  it("tells a failed read from one still to come", async () => {
    answers({}, false);
    const { result } = renderHook(() => useLeaving(true));
    expect(result.current).toMatchObject({ data: null, failed: false });
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.data).toBeNull();
  });
});

describe("the logo search", () => {
  const type = (q: string) => fireEvent.change(screen.getByPlaceholderText(/Search icons/), { target: { value: q } });
  const draw = () => render(<IconPicker value="" onChange={() => {}} catColor="var(--primary)" />);

  it("holds shapes until the answer, and only then says nothing was found", async () => {
    answers([]);
    draw();
    type("zzz");
    expect(screen.queryByText("No icon found.")).toBeNull();
    expect(await screen.findByText("Searching the icons…")).toBeInTheDocument();
    expect(await screen.findByText("No icon found.")).toBeInTheDocument();
    expect(document.querySelectorAll(".aerie-skeleton")).toHaveLength(0);
  });

  it("says so when a later search fails, above the icons already there", async () => {
    answers([{ slug: "plex", name: "Plex" }]);
    draw();
    type("plex");
    expect(await screen.findByRole("button", { name: /plex/ })).toBeInTheDocument();
    answers({}, false);
    type("plexx");
    expect(await screen.findByText("The icons couldn’t be searched.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /plex/ })).toBeInTheDocument();
  });

  it("says when the search failed", async () => {
    answers({}, false);
    draw();
    type("plex");
    expect(await screen.findByText("The icons couldn’t be searched.")).toBeInTheDocument();
    expect(document.querySelectorAll(".aerie-skeleton")).toHaveLength(0);
  });
});
