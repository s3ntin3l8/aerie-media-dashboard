// Which stuck downloads can be tried with another release.
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/integrations/registry", () => ({ getServiceConfigs: vi.fn(), getServiceSecret: vi.fn() }));

import { toItems } from "@/lib/media/downloads";

const item = (over: object) => toItems("radarr", [{ id: 1, title: "R", ...over }])[0];
const warning = { trackedDownloadStatus: "warning" };

describe("retryable", () => {
  it.each([
    ["stalled while fetching", { ...warning, status: "warning", trackedDownloadState: "downloading" }],
    ["failed", { status: "failed" }],
    ["waiting to be failed", { trackedDownloadState: "failedPending" }],
  ])("is true when %s", (_, over) => {
    expect(item(over)).toMatchObject({ state: "attention", retryable: true });
  });

  it.each([
    ["blocked at import", { ...warning, trackedDownloadState: "importBlocked" }],
    ["finished and flagged", { ...warning, status: "completed" }],
    ["ignored", { trackedDownloadState: "ignored" }],
    ["downloading fine", { status: "downloading" }],
  ])("is absent when %s", (_, over) => {
    expect(item(over).retryable).toBeUndefined();
  });

  it("is true for a pack with one failed record beside one blocked at import", () => {
    const [pack] = toItems("sonarr", [
      { id: 1, downloadId: "p", title: "R", trackedDownloadState: "importBlocked" },
      { id: 2, downloadId: "p", title: "R", status: "failed" },
    ]);
    expect(pack.retryable).toBe(true);
  });
});
