import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";

// Plex's page: two tabs once it has a key, each with its own address.
const address = vi.hoisted(() => ({ changed: new Set<() => void>() }));
vi.mock("next/navigation", async () => {
  const React = await import("react");
  return {
    useRouter: () => ({ push: vi.fn() }),
    useSearchParams: () => new URLSearchParams(
      React.useSyncExternalStore(
        (on) => {
          address.changed.add(on);
          return () => address.changed.delete(on);
        },
        () => window.location.search,
      ),
    ),
  };
});
vi.mock("@/app/(portal)/admin/actions", () => ({}));
vi.mock("@/components/portal/DataProvider", () => {
  const useData = vi.fn();
  return { useData, useSnapshot: (pick: (s: unknown) => unknown) => pick(useData()), useRefresh: () => vi.fn(), usePatchData: () => vi.fn() };
});
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ favorites: [], toggleFavorite: vi.fn(), setModalOpen: vi.fn() }) }));
vi.mock("@/components/views/admin/AdminPlex", () => ({ AdminPlex: () => <div>maintenance content</div> }));

import { useData } from "@/components/portal/DataProvider";
import { ServiceView } from "@/components/views/admin/service/ServiceView";

const plex = {
  id: "plex", name: "Plex", cat: "stream", icon: "play_circle", host: "plex.test", scheme: "https", embeddable: false,
  active: true, hasSecret: true, version: "1.42", status: "up", uptime: 99, ms: 5, beats: [1], note: "",
};
const seed = (service: object) => vi.mocked(useData).mockReturnValue({ allServices: [service], groups: [], visibility: [], adminGroup: "admins" } as never);

const realReplace = window.history.replaceState.bind(window.history);
const open = (query = "") => {
  realReplace(null, "", `/admin/services/plex${query}`);
  return render(<ServiceView id="plex" />);
};
const tab = (name: RegExp) => screen.getByRole("tab", { name });
const selected = () => screen.getByRole("tab", { selected: true }).textContent;

beforeEach(() => {
  seed(plex);
  vi.spyOn(window.history, "replaceState").mockImplementation((...args) => {
    realReplace(...args);
    act(() => address.changed.forEach((on) => on()));
  });
});
afterEach(() => vi.restoreAllMocks());

describe("Plex's page", () => {
  it("without a key shows the settings only", () => {
    seed({ ...plex, hasSecret: false });
    open("?tab=maintenance");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Note")).toBeInTheDocument();
    expect(screen.queryByText("maintenance content")).not.toBeInTheDocument();
  });

  it.each(["", "?tab=maintenance", "?tab=nope"])("with a key opens Maintenance for “%s”", (query) => {
    open(query);
    expect(selected()).toBe("Maintenance");
    expect(screen.getByRole("tabpanel", { name: "Maintenance" })).toHaveTextContent("maintenance content");
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("can be linked to the settings", () => {
    open("?tab=settings");
    expect(selected()).toBe("Settings");
    expect(screen.getByLabelText("Note")).toBeInTheDocument();
  });

  it("puts the open tab in the address and keeps unsaved changes, saying they are there", () => {
    open("?tab=settings");
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Films" } });
    fireEvent.click(tab(/Maintenance/));
    expect(window.location.search).toBe("?tab=maintenance");
    expect(tab(/Settings/)).toHaveTextContent("Settings · unsaved");
    fireEvent.click(tab(/Settings/));
    expect(screen.getByLabelText("Note")).toHaveValue("Films");
    expect(screen.getByRole("button", { name: "Discard" })).toBeEnabled();
    // The unsaved guard's mark on the history entry survives, so Back is still caught.
    expect(window.history.state?.aerieUnsaved).toBe(true);
  });

  it("moves between the tabs with the arrows, Home and End", () => {
    open();
    const list = screen.getByRole("tablist");
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(selected()).toBe("Settings");
    expect(tab(/Settings/)).toHaveFocus();
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(selected()).toBe("Maintenance");
    fireEvent.keyDown(list, { key: "End" });
    expect(selected()).toBe("Settings");
    fireEvent.keyDown(list, { key: "Home" });
    expect(selected()).toBe("Maintenance");
    fireEvent.keyDown(list, { key: "x" });
    expect(tab(/Maintenance/)).toHaveAttribute("tabindex", "0");
    expect(tab(/Settings/)).toHaveAttribute("tabindex", "-1");
  });

  it("stays on the settings when the key is saved there", () => {
    seed({ ...plex, hasSecret: false });
    const view = open();
    seed(plex);
    view.rerender(<ServiceView id="plex" />);
    expect(selected()).toBe("Settings");
  });
});
