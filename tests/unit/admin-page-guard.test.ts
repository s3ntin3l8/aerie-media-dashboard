import { describe, it, expect, vi, beforeEach } from "vitest";
import { readdirSync } from "node:fs";
import React from "react";

// The Admin pages are server components that check the session role themselves. The real
// next/navigation redirect() throws to halt rendering; mimic that so the control flow is
// exercised. The views are client components we don't want to render here.
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));
const sessionUser = vi.hoisted(() => ({ role: "admin" as "admin" | "user" }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn(async () => sessionUser) }));
vi.mock("@/components/views/admin/ServicesView", () => ({ ServicesView: () => null }));
vi.mock("@/components/views/admin/PeopleView", () => ({ PeopleView: () => null }));
vi.mock("@/components/views/admin/PermissionsView", () => ({ PermissionsView: () => null }));
vi.mock("@/components/views/admin/ActivityView", () => ({ ActivityView: () => null }));
vi.mock("@/components/views/admin/PlexView", () => ({ PlexView: () => null }));
vi.mock("@/components/views/admin/service/ServiceView", () => ({ ServiceView: () => null }));
vi.mock("@/lib/integrations/registry", () => ({ getServiceConfigs: vi.fn(async () => [{ id: "sonarr" }]) }));

import { ServicesView } from "@/components/views/admin/ServicesView";
import { PeopleView } from "@/components/views/admin/PeopleView";
import { PermissionsView } from "@/components/views/admin/PermissionsView";
import { ActivityView } from "@/components/views/admin/ActivityView";
import { PlexView } from "@/components/views/admin/PlexView";
import ServicesPage from "@/app/(portal)/admin/page";
import PeoplePage from "@/app/(portal)/admin/people/page";
import PermissionsPage from "@/app/(portal)/admin/permissions/page";
import ActivityPage from "@/app/(portal)/admin/activity/page";
import VisibilityPage from "@/app/(portal)/admin/visibility/page";
import PlexPage from "@/app/(portal)/admin/plex/page";
import ServicePage from "@/app/(portal)/admin/services/[id]/page";
import NewServicePage from "@/app/(portal)/admin/services/new/page";
import { ServiceView } from "@/components/views/admin/service/ServiceView";
import { getServiceConfigs } from "@/lib/integrations/registry";

const services = (tab?: string | string[]) => ServicesPage({ searchParams: Promise.resolve({ tab }) });

const servicePage = (id: string) => ServicePage({ params: Promise.resolve({ id }) });
const newServicePage = (query: { host?: string; tls?: string } = {}) => NewServicePage({ searchParams: Promise.resolve(query) });

const PAGES: [string, () => Promise<unknown>, React.ElementType][] = [
  ["/admin", () => services(), ServicesView],
  ["/admin/people", PeoplePage, PeopleView],
  ["/admin/permissions", PermissionsPage, PermissionsView],
  ["/admin/activity", ActivityPage, ActivityView],
  ["/admin/plex", PlexPage, PlexView],
  ["/admin/services/[id]", () => servicePage("sonarr"), ServiceView],
  ["/admin/services/new", () => newServicePage(), ServiceView],
];
/** Pages that only send an admin on to where the part went. */
const MOVED: [string, () => Promise<unknown>, string][] = [["/admin/visibility", VisibilityPage, "/admin/permissions"]];

beforeEach(() => {
  vi.clearAllMocks();
  sessionUser.role = "admin";
});

describe("Admin pages", () => {
  it("has a case here for every page under app/(portal)/admin", () => {
    const found = readdirSync("app/(portal)/admin", { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith("page.tsx"))
      .map((f) => `/admin/${f}`.replace(/\/page\.tsx$/, ""));
    expect(found.sort()).toEqual([...PAGES, ...MOVED].map(([path]) => path).sort());
  });

  it.each(PAGES)("%s shows its own part to an admin", async (_path, page, view) => {
    const el = await page();
    expect(React.isValidElement(el) && el.type === view).toBe(true);
  });

  it.each([...PAGES, ...MOVED].map(([path, page]) => [path, page] as const))("%s sends anyone else home", async (_path, page) => {
    sessionUser.role = "user";
    await expect(page()).rejects.toThrow(/^NEXT_REDIRECT:\/$/);
  });
});

describe("moved Admin pages", () => {
  it.each(MOVED)("%s redirects an admin", async (_path, page, to) => {
    await expect(page()).rejects.toThrow(`NEXT_REDIRECT:${to}`);
  });
});

describe("a service's page", () => {
  it("answers not-found for an id that no service has", async () => {
    await expect(servicePage("nope")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("does not say which ids exist to someone who isn't an admin", async () => {
    sessionUser.role = "user";
    await expect(servicePage("nope")).rejects.toThrow(/^NEXT_REDIRECT:\/$/);
    expect(getServiceConfigs).not.toHaveBeenCalled();
  });

  it("fills a new service in from a found address, and ignores what isn't one", async () => {
    const found = (await newServicePage({ host: "grafana.lan", tls: "1" })) as React.ReactElement<{ prefill?: object }>;
    expect(found.props.prefill).toMatchObject({ name: "grafana", host: "grafana.lan", scheme: "https" });
    const bad = (await newServicePage({ host: "evil.test/<script>" })) as React.ReactElement<{ prefill?: object }>;
    expect(bad.props.prefill).toBeUndefined();
  });
});

describe("old /admin?tab= addresses", () => {
  it.each([
    ["members", "/admin/people"],
    ["visibility", "/admin/permissions"],
    ["permissions", "/admin/permissions"],
    ["plex", "/admin/plex"],
    ["operations", "/admin/activity"],
  ])("?tab=%s leads to %s", async (tab, to) => {
    await expect(services(tab)).rejects.toThrow(`NEXT_REDIRECT:${to}`);
  });

  it.each(["services", "bogus", "constructor"])("?tab=%s opens Services", async (tab) => {
    const el = await services(tab);
    expect(React.isValidElement(el) && el.type === ServicesView).toBe(true);
  });

  it("does not redirect someone who isn't an admin to the new address", async () => {
    sessionUser.role = "user";
    await expect(services("members")).rejects.toThrow(/^NEXT_REDIRECT:\/$/);
  });
});
