import { describe, it, expect, vi, beforeEach } from "vitest";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";

const getSessionUser = vi.fn();
vi.mock("@/lib/session", () => ({ getSessionUser: () => getSessionUser() }));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
const redirect = vi.fn();
vi.mock("next/navigation", () => ({ notFound: () => notFound(), redirect: (to: string) => redirect(to) }));
vi.mock("@/components/views/requests/RequestsScreen", () => ({ RequestsScreen: () => null }));
vi.mock("@/components/views/system/SystemView", () => ({ SystemView: () => null }));
vi.mock("@/components/views/Streams", () => ({ Streams: () => null }));
vi.mock("@/components/views/TitlePage", () => ({ TitlePage: () => null }));
vi.mock("@/components/views/Downloads", () => ({ Downloads: () => null }));
vi.mock("@/components/views/Space", () => ({ Space: () => null }));
vi.mock("@/components/views/LibraryNumbers", () => ({ LibraryNumbers: () => null }));
const getSnapshotFast = vi.hoisted(() => vi.fn(async () => ({ snapshot: { services: [], metrics: null, storage: [{ path: "/data", totalBytes: 100, freeBytes: 9 }] }, stale: false })));
vi.mock("@/lib/data/snapshot", () => ({ getSnapshotFast }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: async () => () => true }));

const statusFor = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("@/lib/data/simpleStatus", () => ({ statusFor }));
vi.mock("@/components/views/SimpleStatusPage", () => ({ SimpleStatusPage: () => null }));

import SimpleStatusRoute from "@/app/(portal)/status/simple/page";
import RequestsPage from "@/app/(portal)/requests/page";
import StatusPage from "@/app/(portal)/status/page";
import StreamsPage from "@/app/(portal)/streams/page";
import DownloadsPage from "@/app/(portal)/downloads/page";
import ServicesPage from "@/app/(portal)/services/page";
import MoviePage from "@/app/(portal)/library/movie/[id]/page";
import SeriesPage from "@/app/(portal)/library/series/[id]/page";
import SystemPage from "@/app/(portal)/system/page";
import SpacePage from "@/app/(portal)/library/space/page";
import NumbersPage from "@/app/(portal)/library/numbers/page";

const as = (levels: SectionLevels) => getSessionUser.mockResolvedValue({ id: "u1", role: "user", levels });
const requestsPage = () => RequestsPage({ searchParams: Promise.resolve({}) });
const pages = { RequestsPage: requestsPage, SystemPage, StatusPage, StreamsPage, ServicesPage };

beforeEach(() => vi.clearAllMocks());

describe("page guards", () => {
  it.each(Object.entries(pages))("%s is not found without any level", async (_name, page) => {
    as(NO_LEVELS);
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("lets a friend open Requests but no system page", async () => {
    as(DEFAULT_SECTION_LEVELS.friends);
    await expect(requestsPage()).resolves.toBeTruthy();
    for (const page of [SystemPage, StatusPage, StreamsPage, ServicesPage]) await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("lets someone with only `approvals` open Requests", async () => {
    as({ ...NO_LEVELS, approvals: "write" });
    await expect(requestsPage()).resolves.toBeTruthy();
  });

  it("serves every page to an admin", async () => {
    as(ADMIN_LEVELS);
    await expect(SystemPage()).resolves.toBeTruthy();
    await expect(StreamsPage()).resolves.toBeTruthy();
    await StatusPage();
    await ServicesPage();
    expect(redirect.mock.calls).toEqual([["/system"], ["/system"]]);
    expect(notFound).not.toHaveBeenCalled();
  });
});

describe("the streams page", () => {
  it("needs streams read, not system write", async () => {
    as({ ...NO_LEVELS, streams: "read" });
    await expect(StreamsPage()).resolves.toBeTruthy();
    as({ ...NO_LEVELS, system: "write" });
    await expect(StreamsPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("the plain status page", () => {
  it("opens with system read and passes the friend's view along", async () => {
    as(DEFAULT_SECTION_LEVELS.friends);
    await expect(SimpleStatusRoute()).resolves.toBeTruthy();
    expect(statusFor).toHaveBeenCalledWith(expect.objectContaining({ id: "u1" }), true);
  });

  it("is not found without it", async () => {
    as(NO_LEVELS);
    await expect(SimpleStatusRoute()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(statusFor).not.toHaveBeenCalled();
  });
});

describe("title pages", () => {
  const pages = [MoviePage, SeriesPage];
  const open = (page: typeof MoviePage, id: string) => page({ params: Promise.resolve({ id }) });

  it("need library read", async () => {
    as({ ...NO_LEVELS, requests: "write" });
    for (const page of pages) await expect(open(page, "9104")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("open with it, for a plain number only", async () => {
    as({ ...NO_LEVELS, library: "read" });
    for (const page of pages) {
      await expect(open(page, "9104")).resolves.toMatchObject({ props: { id: 9104 } });
      await expect(open(page, "abc")).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });
});

describe("the downloads page", () => {
  it("needs downloads read", async () => {
    as({ ...NO_LEVELS, downloads: "read" });
    await expect(DownloadsPage()).resolves.toBeTruthy();
    as(DEFAULT_SECTION_LEVELS.friends);
    await expect(DownloadsPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("Free up space", () => {
  it("needs library write, and reads nothing without it", async () => {
    getSessionUser.mockResolvedValue({ id: "u", role: "user", levels: { ...NO_LEVELS, library: "read" } });
    await expect(SpacePage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(getSnapshotFast).not.toHaveBeenCalled();
  });

  it("gives the disks to someone without system read", async () => {
    getSessionUser.mockResolvedValue({ id: "u", role: "user", levels: { ...NO_LEVELS, library: "write" } });
    const page = await SpacePage();
    expect(page.props.disks).toEqual([{ name: "/data", usedBytes: 91, totalBytes: 100 }]);
  });
});

describe("the library in numbers", () => {
  it("needs library read", async () => {
    as(NO_LEVELS);
    await expect(NumbersPage()).rejects.toThrow("NEXT_NOT_FOUND");
    as({ ...NO_LEVELS, library: "read" });
    await expect(NumbersPage()).resolves.toBeTruthy();
  });
});
