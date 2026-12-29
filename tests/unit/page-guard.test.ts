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
vi.mock("@/components/views/Status", () => ({ Status: () => null }));
vi.mock("@/components/views/Streams", () => ({ Streams: () => null }));

const statusFor = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("@/lib/data/simpleStatus", () => ({ statusFor }));
vi.mock("@/components/views/SimpleStatusPage", () => ({ SimpleStatusPage: () => null }));

import SimpleStatusRoute from "@/app/(portal)/status/simple/page";
import RequestsPage from "@/app/(portal)/requests/page";
import StatusPage from "@/app/(portal)/status/page";
import StreamsPage from "@/app/(portal)/streams/page";
import ServicesPage from "@/app/(portal)/services/page";

const as = (levels: SectionLevels) => getSessionUser.mockResolvedValue({ id: "u1", role: "user", levels });
const requestsPage = () => RequestsPage({ searchParams: Promise.resolve({}) });
const pages = { RequestsPage: requestsPage, StatusPage, StreamsPage, ServicesPage };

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
    for (const page of [StatusPage, StreamsPage, ServicesPage]) await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("serves every page to an admin", async () => {
    as(ADMIN_LEVELS);
    await expect(StatusPage()).resolves.toBeTruthy();
    await expect(StreamsPage()).resolves.toBeTruthy();
    await ServicesPage();
    expect(redirect).toHaveBeenCalledWith("/status");
    expect(notFound).not.toHaveBeenCalled();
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
