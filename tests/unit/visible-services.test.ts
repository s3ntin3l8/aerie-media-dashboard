/* eslint-disable react-hooks/rules-of-hooks --
   useVisibleServices has no useState/useEffect; it only reads useData()/usePortal() (both stubbed
   here) and filters. Calling it directly in node tests is intentional and safe. */
import { describe, it, expect, vi, beforeEach } from "vitest";

// useVisibleServices reads useData()/usePortal(). Members get a list the server already
// filtered; only an admin previewing as a member is filtered here, with the real isVisible().
// The hook has no useState/useEffect, so with the two context hooks stubbed it can be called
// directly to exercise every mode × role branch without rendering.
vi.mock("@/components/portal/DataProvider", () => {
  const useData = vi.fn();
  return { useData, useSnapshot: (pick: (s: unknown) => unknown) => pick(useData()) };
});
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: vi.fn() }));

import { useData } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import type { Category } from "@/lib/types";

const svc = (id: string, cat: Category) => ({ id, cat });
const SERVICES = [
  svc("plex", "stream"),
  svc("overseerr", "request"),
  svc("sonarr", "automation"),
  svc("gatus", "monitor"),
  svc("prometheus", "infra"),
  svc("beszel", "infra"),
];

/** `preview` = an admin looking as a member; `member` = the real thing, with no rules sent. */
const setup = (who: "admin" | "preview" | "member", visibility: { serviceId: string; groupName: string; visible: boolean }[] = []) => {
  vi.mocked(useData).mockReturnValue({ services: SERVICES as never, visibility } as never);
  vi.mocked(usePortal).mockReturnValue({
    role: who === "admin" ? "admin" : "user",
    user: { role: who === "member" ? "user" : "admin" },
  } as never);
};

const ids = (mode: Parameters<typeof useVisibleServices>[0]) => useVisibleServices(mode).map((s) => s.id);

beforeEach(() => vi.clearAllMocks());

describe("useVisibleServices", () => {
  it("admins see every service in every mode", () => {
    setup("admin");
    for (const mode of ["launcher", "status", "bare"] as const) expect(ids(mode)).toEqual(SERVICES.map((s) => s.id));
  });

  it("takes a member's list as the server sent it, applying only the mode's exclusions", () => {
    // `visibility` arrives empty, so filtering again would drop the shared sonarr.
    setup("member");
    expect(ids("bare")).toEqual(SERVICES.map((s) => s.id));
    expect(ids("launcher")).toEqual(["plex", "overseerr", "sonarr", "gatus"]);
    expect(ids("status")).toEqual(["plex", "overseerr", "sonarr", "gatus"]);
  });

  it("filters a previewing admin as the group `friends`", () => {
    setup("preview");
    expect(ids("launcher")).toEqual(["plex", "overseerr"]);

    setup("preview", [
      { serviceId: "sonarr", groupName: "friends", visible: true },
      { serviceId: "plex", groupName: "friends", visible: false },
      { serviceId: "gatus", groupName: "family", visible: true },
      { serviceId: "prometheus", groupName: "friends", visible: true },
    ]);
    expect(ids("bare")).toEqual(["overseerr", "sonarr", "prometheus"]);
    expect(ids("status")).toEqual(["overseerr", "sonarr"]);
  });
});
