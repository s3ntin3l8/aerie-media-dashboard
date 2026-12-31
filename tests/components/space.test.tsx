import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";

const phone = vi.hoisted(() => ({ value: false }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => phone.value }));
const search = vi.hoisted(() => ({ value: "" }));
// As Next does, follows the address once it has been written (`search` is what it starts with).
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search || search.value) }));
const portal = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal.value }));
vi.mock("@/app/(portal)/library/actions", () => ({ startReplacement: vi.fn(), retryReplacementImport: vi.fn(), allowReplacementUpgrades: vi.fn() }));
// Stand-ins for the tabs later parts add.
vi.mock("@/components/space/tabs", async () => {
  const { OptimizeTab } = await import("@/components/space/OptimizeTab");
  return {
    SPACE_TABS: [
      { id: "optimize", label: "Optimize files", icon: "compress", Component: OptimizeTab },
      { id: "unwatched", label: "Not watched", icon: "delete", Component: () => <p>Unwatched list</p> },
      { id: "people", label: "By person", icon: "group", requires: [{ section: "approvals", level: "read" }], Component: () => <p>People list</p> },
    ],
  };
});

import { Space } from "@/components/views/Space";

const TB = 1_099_511_627_776;
const full = { name: "/data", usedBytes: 16.4 * TB, totalBytes: 18 * TB };
const other = { name: "/archive", usedBytes: 4 * TB, totalBytes: 16 * TB };
const tab = (name: string) => screen.getByRole("tab", { name });

beforeEach(() => {
  phone.value = false;
  search.value = "";
  portal.value = { levels: ADMIN_LEVELS };
  window.history.replaceState(null, "", "/library/space");
});

describe("Free up space: the disk", () => {
  it("shows the fullest disk as a bar and keeps the others readable", () => {
    render(<Space disks={[full, other]} />);
    expect(screen.getByRole("heading", { level: 1, name: "Free up space" })).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "/data used" })).toHaveAttribute("aria-valuenow", "91");
    expect(screen.getByText("1.6 TB of 18.0 TB is free")).toBeInTheDocument();
    expect(screen.getByText("1 more disk")).toBeInTheDocument();
    expect(screen.getByText("/archive is 25% full, 12.0 TB is free")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Library" })).not.toBeInTheDocument();
  });

  it("is one sentence with a way back on a phone", () => {
    phone.value = true;
    render(<Space disks={[full]} />);
    expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");
    expect(screen.getByText("/data is 91% full, 1.6 TB is free")).toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByText(/more disk/)).not.toBeInTheDocument();
  });

  it("says so when no disk can be read, and counts several others", () => {
    const { unmount } = render(<Space disks={[]} />);
    expect(screen.getByText("Disk space can’t be read right now.")).toBeInTheDocument();
    unmount();
    render(<Space disks={[full, other, { ...other, name: "/backup" }]} />);
    expect(screen.getByText("2 more disks")).toBeInTheDocument();
  });

  it("has a place for the forecast's line", () => {
    render(<Space disks={[full]} forecast="Full in about 3 weeks" />);
    expect(screen.getByText("Full in about 3 weeks")).toBeInTheDocument();
  });
});

describe("Free up space: tabs", () => {
  it("opens the first tab, with what always stays", () => {
    render(<Space disks={[full]} />);
    expect(tab("Optimize files")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Dolby Vision, object sound and all languages are kept");
  });

  it("opens the tab in the address, and the first for an unknown one", () => {
    search.value = "tab=unwatched";
    const { unmount } = render(<Space disks={[full]} />);
    expect(screen.getByRole("tabpanel", { name: /Not watched/ })).toHaveTextContent("Unwatched list");
    unmount();
    search.value = "tab=nothing";
    render(<Space disks={[full]} />);
    expect(tab("Optimize files")).toHaveAttribute("aria-selected", "true");
  });

  it("writes the chosen tab into the address and shows it", () => {
    const { rerender } = render(<Space disks={[full]} />);
    fireEvent.click(tab("By person"));
    expect(window.location.search).toBe("?tab=people");
    // Next renders again when the address is written; here that is by hand.
    rerender(<Space disks={[full]} />);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("People list");
    expect(tab("By person")).toHaveAttribute("aria-selected", "true");
  });

  it("moves with the arrow keys, Home and End", () => {
    render(<Space disks={[full]} />);
    expect(tab("Optimize files")).toHaveAttribute("tabindex", "0");
    expect(tab("Not watched")).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(tab("Optimize files"), { key: "ArrowLeft" });
    expect(window.location.search).toBe("?tab=people");
    expect(tab("By person")).toHaveFocus();
    fireEvent.keyDown(tab("By person"), { key: "ArrowRight" });
    expect(window.location.search).toBe("?tab=unwatched");
    fireEvent.keyDown(tab("Optimize files"), { key: "End" });
    expect(window.location.search).toBe("?tab=people");
    fireEvent.keyDown(tab("By person"), { key: "Home" });
    expect(window.location.search).toBe("?tab=optimize");
    fireEvent.keyDown(tab("Optimize files"), { key: "a" });
    expect(window.location.search).toBe("?tab=optimize");
  });

  it("leaves out a tab whose level the person doesn't have, address or not", () => {
    portal.value = { levels: { ...NO_LEVELS, library: "write" } };
    search.value = "tab=people";
    render(<Space disks={[full]} />);
    expect(screen.queryByRole("tab", { name: /By person/ })).not.toBeInTheDocument();
    expect(screen.queryByText("People list")).not.toBeInTheDocument();
    expect(tab("Optimize files")).toHaveAttribute("aria-selected", "true");
  });
});
