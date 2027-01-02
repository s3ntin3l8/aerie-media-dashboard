import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import type { SpacePeople } from "@/lib/media/spaceTypes";

const phone = vi.hoisted(() => ({ value: false }));
// The other tab (tabs.ts) pulls these in.
vi.mock("@/app/(portal)/library/space/actions", () => ({ removeUnwatched: vi.fn() }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: {}, setModalOpen: vi.fn() }) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => phone.value }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/title/TitleLink", () => ({ TitleLink: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
// SPACE_TABS holds "Optimize files", which reaches server actions.
vi.mock("@/app/(portal)/library/actions", () => ({ startReplacement: vi.fn(), retryReplacementImport: vi.fn(), allowReplacementUpgrades: vi.fn(), restoreReplaced: vi.fn() }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: () => {} }) }));

import { PeopleTab } from "@/components/space/PeopleTab";
import { SPACE_TABS } from "@/components/space/tabs";

const GiB = 1024 ** 3;
const PEOPLE: SpacePeople = {
  history: { known: true, since: "2023-01-01" },
  unread: [],
  people: [
    { key: "u2", name: "Milo Brandt", you: false, titles: 4, sizeBytes: 400 * GiB, quietBytes: 100 * GiB },
    { key: "none", name: "Not requested", you: false, titles: 1, sizeBytes: 100 * GiB, quietBytes: 0 },
  ],
};
const title = (n: number, more: object = {}) => ({ kind: "movie", title: `Film ${n}`, tmdbId: n, sizeBytes: (10 - n) * GiB, lastPlayed: { known: true, at: null }, quiet: false, ...more });
const TITLES = [title(1, { kind: "series", tmdbId: 8, tvdbId: 80, seasons: [1, 2], largestSeason: 2 }), title(2), title(3), title(4)];

let body: SpacePeople;
let status = 200;
const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes("person=") ? { ...body, titles: TITLES } : body), { status }));

beforeEach(() => {
  phone.value = false;
  body = PEOPLE;
  status = 200;
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/library/space?tab=people");
});
afterEach(() => vi.unstubAllGlobals());

const row = (name: RegExp) => screen.findByRole("button", { name });

describe("By person", () => {
  it("is the tab for people who may also see requests", () => {
    expect(SPACE_TABS.find((t) => t.id === "people")?.requires).toEqual([{ section: "approvals", level: "read" }]);
  });

  it("shows each person's figures and how it is counted, and opens their titles", async () => {
    render(<PeopleTab />);
    const milo = await row(/Milo Brandt/);
    expect(milo).toHaveTextContent("4 titles");
    expect(milo).toHaveTextContent("400 GB");
    expect(milo).toHaveTextContent("100 GB not watched for 12 months");
    expect(screen.getByText("Added without a request")).toBeInTheDocument();
    // Nothing of theirs is old, so nothing is said about it.
    expect(screen.getByRole("button", { name: /Not requested/ })).not.toHaveTextContent("not watched");
    expect(screen.getByText(/counts for the first person/)).toBeInTheDocument();

    await act(async () => fireEvent.click(milo));
    expect(milo).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("Series, seasons 1 and 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Find smaller ones for Film 1" })).toHaveAttribute("href", "/library/space?tab=optimize&find=series:80:2");
    expect(screen.getByRole("link", { name: "Find smaller ones for Film 2" })).toHaveAttribute("href", "/library/space?tab=optimize&find=movie:2");
    expect(screen.queryByText("Film 4")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show 1 more" }));
    expect(screen.getByText("Film 4")).toBeInTheDocument();
  });

  it("opens the person of the address on a desktop, as the library's numbers link to them", async () => {
    window.history.replaceState(null, "", "/library/space?tab=people&person=u2");
    render(<PeopleTab />);
    expect(await row(/Milo Brandt/)).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("Film 2")).toBeInTheDocument();
  });

  it("opens a person on their own page on a phone, and goes back", async () => {
    phone.value = true;
    const view = render(<PeopleTab />);
    const milo = await row(/Milo Brandt/);
    await act(async () => fireEvent.click(milo));
    expect(window.location.search).toBe("?tab=people&person=u2");
    view.rerender(<PeopleTab />);
    expect(screen.getByRole("heading", { name: "Milo Brandt" })).toBeInTheDocument();
    expect(await screen.findByText("Film 2")).toBeInTheDocument();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "By person" }));
    expect(back).toHaveBeenCalled();
    back.mockRestore();
  });

  it("goes back to the list from a page opened by its address", async () => {
    phone.value = true;
    window.history.replaceState(null, "", "/library/space?tab=people&person=u2");
    render(<PeopleTab />);
    fireEvent.click(await screen.findByRole("button", { name: "By person" }));
    expect(window.location.search).toBe("?tab=people");
  });

  it("leaves out what was watched without a history, and says why", async () => {
    body = { ...PEOPLE, history: { known: false, why: "other-server" }, unread: ["series"], people: PEOPLE.people.map(({ quietBytes: _, ...p }) => p) };
    render(<PeopleTab />);
    expect(await row(/Milo Brandt/)).not.toHaveTextContent("not watched");
    expect(screen.getByText(/keeps no history/)).toBeInTheDocument();
    expect(screen.getByText(/Series can’t be read/)).toBeInTheDocument();
  });

  it.each([
    [{ ...PEOPLE, people: [], problem: "requests-incomplete" as const }, 200, /too many requests/],
    [{ ...PEOPLE, people: [] }, 200, "No files to count yet."],
    [PEOPLE, 500, "Space per person can’t be read right now."],
  ])("says when there is nothing to show (%#)", async (answer, code, text) => {
    body = answer;
    status = code;
    render(<PeopleTab />);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});
