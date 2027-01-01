import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import React from "react";

vi.mock("@/app/(portal)/actions", () => ({ signOutAction: vi.fn(), setFavoritesAction: vi.fn() }));

import { PortalProvider, usePortal } from "@/components/portal/PortalProvider";
import { DataProvider, useData } from "@/components/portal/DataProvider";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { MobileNav } from "@/components/mobile/MobileNav";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";
import type { AppUser, Role, Service } from "@/lib/types";
import { emptySnapshot } from "../snapshotFixture";

const POLL_IDLE = 12_000;
let answer: { role: Role; levels: Readonly<SectionLevels> } | undefined;
let services: Service[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  answer = undefined;
  services = [];
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({ ...emptySnapshot(), services, viewer: answer }) })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Probe() {
  const { role, levels, toggleRole, user } = usePortal();
  const apps = useVisibleServices("bare");
  return (
    <>
      <span data-testid="access">{`${role} ${levels.requests}/${levels.system}`}</span>
      <span data-testid="own">{`${user.role} ${user.levels.requests}`}</span>
      <span data-testid="apps">{apps.map((s) => s.id).join()}</span>
      <span data-testid="leaked">{String("viewer" in useData())}</span>
      <button onClick={toggleRole}>preview</button>
    </>
  );
}

const person = (role: Role, levels: Readonly<SectionLevels>): AppUser =>
  ({ id: "u1", name: "Mia", email: "mia@x", role, groups: [], levels }) as AppUser;
const tree = (user: AppUser) => (
  <PortalProvider user={user} previewLevels={DEFAULT_SECTION_LEVELS.friends}>
    <DataProvider initial={emptySnapshot()}>
      <MobileNav />
      <Probe />
    </DataProvider>
  </PortalProvider>
);
const poll = () => act(async () => { await vi.advanceTimersByTimeAsync(POLL_IDLE); });
const access = () => screen.getByTestId("access").textContent;
const requestsLink = () => screen.queryByRole("link", { name: /Requests/ });

describe("section levels in an open browser", () => {
  it("shows a newly allowed section after the next poll, and drops a revoked one", async () => {
    render(tree(person("user", NO_LEVELS)));
    expect(requestsLink()).toBeNull();

    answer = { role: "user", levels: { ...NO_LEVELS, requests: "read" } };
    await poll();
    expect(requestsLink()).toBeInTheDocument();
    expect(screen.getByTestId("leaked")).toHaveTextContent("false");

    answer = { role: "user", levels: NO_LEVELS };
    await poll();
    expect(requestsLink()).toBeNull();
  });

  it("keeps an admin's member preview across polls", async () => {
    render(tree(person("admin", ADMIN_LEVELS)));
    fireEvent.click(screen.getByText("preview"));
    expect(access()).toBe("user write/read");
    answer = { role: "admin", levels: ADMIN_LEVELS };
    await poll();
    expect(access()).toBe("user write/read");
    fireEvent.click(screen.getByText("preview"));
    expect(access()).toBe("admin write/write");
  });

  it("follows a role that was taken away", async () => {
    render(tree(person("admin", ADMIN_LEVELS)));
    answer = { role: "user", levels: DEFAULT_SECTION_LEVELS.guests };
    await poll();
    expect(access()).toBe("user none/none");
    fireEvent.click(screen.getByText("preview"));
    expect(access()).toBe("user none/none");
  });

  it("doesn't resume a preview when the admin role comes back", async () => {
    render(tree(person("admin", ADMIN_LEVELS)));
    fireEvent.click(screen.getByText("preview"));
    answer = { role: "user", levels: DEFAULT_SECTION_LEVELS.guests };
    await poll();
    answer = { role: "admin", levels: ADMIN_LEVELS };
    await poll();
    expect(access()).toBe("admin write/write");
  });

  it("keeps the services the server sent for a demoted admin's own groups", async () => {
    // The server already filtered this list, and qbittorrent is not visible to friends by default.
    services = [{ id: "qbittorrent", name: "qBittorrent", cat: "automation", active: true } as unknown as Service];
    render(tree(person("admin", ADMIN_LEVELS)));
    answer = { role: "admin", levels: ADMIN_LEVELS };
    await poll();
    expect(screen.getByTestId("apps")).toHaveTextContent("qbittorrent");
    fireEvent.click(screen.getByText("preview"));
    expect(screen.getByTestId("apps")).toBeEmptyDOMElement();

    answer = { role: "user", levels: DEFAULT_SECTION_LEVELS.guests };
    await poll();
    expect(screen.getByTestId("own")).toHaveTextContent("user none");
    expect(screen.getByTestId("apps")).toHaveTextContent("qbittorrent");
  });

  it("takes the levels of a newer server render over an earlier poll", async () => {
    const { rerender } = render(tree(person("user", NO_LEVELS)));
    answer = { role: "user", levels: { ...NO_LEVELS, requests: "read" } };
    await poll();
    rerender(tree(person("user", { ...NO_LEVELS, requests: "write" })));
    expect(access()).toBe("user write/none");
  });
});
