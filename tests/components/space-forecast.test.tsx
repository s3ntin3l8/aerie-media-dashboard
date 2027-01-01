// The forecast's line on "Free up space": worded on the server, for the fullest disk this person sees.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NO_LEVELS } from "@/lib/auth/sections";

const state = vi.hoisted(() => ({ lines: vi.fn(), disks: vi.fn() }));
vi.mock("@/lib/auth/pageGuard", () => ({ guardPage: async () => ({ id: "u", role: "user" }) }));
vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: async () => "sees" }));
vi.mock("@/lib/data/snapshot", () => ({ getSnapshotFast: async () => ({ snapshot: "snapshot" }) }));
// What it leaves out for whom is tests/unit/space-disks.test.ts.
vi.mock("@/lib/data/spaceDisks", () => ({ spaceDisks: state.disks }));
vi.mock("@/lib/data/diskForecast", () => ({ diskForecasts: state.lines }));
// A person without `system` read: the snapshot in the browser has no disks and no lines.
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ diskForecasts: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ diskForecasts: [] }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: { ...NO_LEVELS, library: "write" } }) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => false }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/space/tabs", () => ({ SPACE_TABS: [] }));

import SpacePage from "@/app/(portal)/library/space/page";

const worded = async (disks: { name: string }[]) => disks.map((d) => ({ name: d.name, text: "Full in about 3 weeks at the current pace" }));

const disk = (name: string) => ({ name, usedBytes: 900, totalBytes: 1000 });

describe("Free up space: when the disk is full", () => {
  it("says it for the fullest of the disks this person may see, without `system` read", async () => {
    state.disks.mockReturnValue([disk("/mnt/media"), disk("/mnt/archive")]);
    state.lines.mockImplementation(worded);
    render(await SpacePage());
    expect(screen.getByText("Full in about 3 weeks at the current pace")).toBeInTheDocument();
    expect(state.disks).toHaveBeenCalledWith("snapshot", "sees");
    expect(state.lines).toHaveBeenLastCalledWith([disk("/mnt/media")]);
  });

  it("shows the page without the line when there is none or the history can't be read", async () => {
    state.disks.mockReturnValue([disk("/mnt/media")]);
    for (const lines of [() => Promise.resolve([]), () => Promise.reject(new Error("no database"))]) {
      state.lines.mockImplementation(lines);
      const { unmount } = render(await SpacePage());
      expect(screen.getByRole("heading", { name: "Free up space" })).toBeInTheDocument();
      expect(screen.queryByText(/current pace/)).not.toBeInTheDocument();
      unmount();
    }
  });
});
