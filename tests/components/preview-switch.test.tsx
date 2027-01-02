// Switching "preview as a member" with the real provider and shell: the open page is read again as a friend,
// and nothing the admin was sent, or is still being sent, shows up in it.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import React from "react";

vi.mock("next/navigation", () => ({ usePathname: () => "/library/movie/9104", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/(portal)/actions", () => ({ signOutAction: vi.fn(), setFavoritesAction: vi.fn() }));
vi.mock("@/app/(portal)/notifications/actions", () => ({ removeEndpointAction: vi.fn(), releaseForeignEndpointAction: vi.fn(async () => false) }));
vi.mock("@/app/(portal)/library/leaving-actions", () => ({ keepTitle: vi.fn() }));
vi.mock("@/app/(portal)/library/actions", () => ({ setMonitored: vi.fn(), startSearch: vi.fn() }));
vi.mock("@/app/(portal)/library/space/actions", () => ({}));
const snap = vi.hoisted(() => ({ services: [], visibility: [], users: [], requests: [], nowPlaying: [] }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => snap, useSnapshot: (pick: (s: unknown) => unknown) => pick(snap), useRefresh: () => () => {} }));
// The bars and the parts of the page that other tests cover.
vi.mock("@/components/portal/TopBar", () => ({ TopBar: () => null }));
vi.mock("@/components/portal/Rail", () => ({ Rail: () => null }));
vi.mock("@/components/portal/EmbedHost", () => ({ EmbedHost: () => null }));
vi.mock("@/components/offline/OfflineSupport", () => ({ OfflineSupport: () => null }));
vi.mock("@/components/title/slots", () => ({ ExtraSections: () => null, SeasonSlot: () => null, EpisodeSlot: () => null }));
vi.mock("@/components/title/Similar", () => ({ Similar: () => null }));
vi.mock("@/components/title/TitleActions", () => ({ TitleActions: () => null }));
vi.mock("@/components/title/RemoveTitle", () => ({ TitleMenu: () => null }));
vi.mock("@/components/title/MonitoringControls", () => ({ TitleMonitoring: () => null }));
vi.mock("@/components/leaving/TitleLeaving", () => ({ TitleLeaving: () => null }));

import { MobileProvider } from "@/components/mobile/MobileProvider";
import { MobileShell } from "@/components/mobile/MobileShell";
import { PortalProvider, usePortal } from "@/components/portal/PortalProvider";
import { usePaletteTitles } from "@/components/library/usePaletteTitles";
import { leaveLibrary, placeFor } from "@/components/library/memory";
import { knownTitle, rememberKnown } from "@/components/title/known";
import { TitlePage } from "@/components/views/TitlePage";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";
import type { TitleDetail } from "@/lib/media/titleTypes";

const PATH = "/library/movie/9104";
const friends: TitleDetail = {
  kind: "movie", tmdbId: 9104, title: "Night Tram", genres: [], releaseDates: {}, serviceId: "s6" as never, libraryKnown: true,
  library: { monitored: true, sizeBytes: 1, state: "available", file: { quality: "WEBDL-2160p", audioLanguages: [], subtitles: [] } },
  request: null, history: [], unavailable: [], incomplete: false, links: {},
};
const admins: TitleDetail = {
  ...friends,
  serviceId: "radarr",
  library: { ...friends.library!, qualityProfile: "Ultra-HD", file: { ...friends.library!.file!, release: "Night.Tram.DEMO" } },
  request: { status: "available", requestedBy: "Milo", own: false },
  history: [{ id: 1, event: "imported", when: "2026-01-02T10:00:00Z" }],
};

/** Every read waits until the test answers it. */
let asked: { url: string; answer: (title: unknown) => Promise<void> }[] = [];
const last = () => asked[asked.length - 1];

function Switch() {
  const { toggleRole } = usePortal();
  return <button onClick={toggleRole}>switch</button>;
}
const Providers = ({ children }: { children: React.ReactNode }) => (
  <PortalProvider user={{ id: "u1", name: "Ada", email: "", role: "admin", groups: [], levels: ADMIN_LEVELS }} previewLevels={DEFAULT_SECTION_LEVELS.friends}>
    <Switch />
    {children}
  </PortalProvider>
);
const open = () =>
  render(
    <Providers>
      <MobileProvider initialIsMobile={false}>
        <MobileShell>
          <TitlePage kind="movie" id={9104} />
        </MobileShell>
      </MobileProvider>
    </Providers>,
  );
const flip = () => fireEvent.click(screen.getByText("switch"));
const ADMINS_ONLY = /What happened|Night\.Tram\.DEMO|Ultra-HD|Milo/;

beforeEach(() => {
  asked = [];
  localStorage.clear();
  // It doesn't heed the abort, like an answer that has already arrived.
  vi.stubGlobal("fetch", (url: string) =>
    new Promise<Response>((resolve) => {
      asked.push({ url, answer: (body) => act(async () => resolve(Response.json(body))) });
    }));
});
afterEach(() => vi.unstubAllGlobals());

it("reads the title again as a friend, and shows nothing of the admin's answer meanwhile", async () => {
  const { container } = open();
  expect(last().url).toBe("/api/media/movie/9104");
  await last().answer(admins);
  expect(container.textContent).toMatch(ADMINS_ONLY);

  flip();
  expect(container.textContent).not.toMatch(ADMINS_ONLY);
  expect(container.textContent).not.toMatch(/WEBDL/);
  expect(last().url).toBe("/api/media/movie/9104?as=friend");
  await last().answer(friends);
  expect(container.textContent).toMatch(/WEBDL/);
  expect(container.textContent).not.toMatch(ADMINS_ONLY);

  flip();
  expect(last().url).toBe("/api/media/movie/9104");
});

it("drops an admin's answer that arrives after the switch", async () => {
  const { container } = open();
  const running = last();
  flip();
  await running.answer(admins);
  expect(container.textContent).not.toMatch(ADMINS_ONLY);
  await last().answer(friends);
  await running.answer(admins);
  expect(container.textContent).toMatch(/WEBDL/);
  expect(container.textContent).not.toMatch(ADMINS_ONLY);
});

it("forgets what the browser kept beyond the page", () => {
  open();
  rememberKnown(PATH, { name: "Kept name" });
  leaveLibrary({ key: "k", data: {} as never, scrollTop: 3 }, "/library?kind=movie");
  flip();
  expect(knownTitle(PATH)).toBeUndefined();
  expect(placeFor("k")).toBeNull();
});

it("empties the search menu's titles, which lie outside the page", async () => {
  const { result } = renderHook(() => ({ ...usePaletteTitles("tram", true), toggle: usePortal().toggleRole }), { wrapper: Providers });
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  await last().answer({ items: [{ title: "Night Tram" }] });
  expect(result.current.items).toHaveLength(1);
  act(() => result.current.toggle());
  expect(result.current).toMatchObject({ items: [], loading: true });
  await vi.waitFor(() => expect(asked).toHaveLength(2));
  expect(last().url).toMatch(/^\/api\/library\?q=tram&.*as=friend$/);
});
