import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";

// The node and Beszel system pickers of Settings, which save their choice through server actions.

const { setPrometheusInstance, setBeszelSystem, refresh } = vi.hoisted(() => ({
  setPrometheusInstance: vi.fn(async () => {}),
  setBeszelSystem: vi.fn(async () => {}),
  refresh: vi.fn(),
}));

vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => refresh }));
vi.mock("@/app/(portal)/admin/actions", () => ({ setPrometheusInstance, setBeszelSystem }));

import { InstanceSelect, BeszelSystemSelect, fmtUptime } from "@/components/status/metricsControls";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("fmtUptime", () => {
  it("formats null, minutes, hours, and days", () => {
    expect(fmtUptime(null)).toBe("—");
    expect(fmtUptime(45)).toBe("0m");
    expect(fmtUptime(12 * 60)).toBe("12m");
    expect(fmtUptime(4 * 3600 + 12 * 60)).toBe("4h 12m");
    expect(fmtUptime(12 * 86400 + 4 * 3600)).toBe("12d 4h");
  });
});

describe("InstanceSelect", () => {
  it("loads node instances and persists the chosen one", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ["node-a", "node-b"] })) as never);
    render(<InstanceSelect className="input" current={null} />);
    // "All nodes" + the two fetched options become available once the effect resolves.
    expect(await screen.findByRole("option", { name: "node-b" })).toBeInTheDocument();
    // Named, so assistive tech announces what the picker chooses (2026-10 audit).
    fireEvent.change(screen.getByRole("combobox", { name: "Prometheus node" }), { target: { value: "node-b" } });
    await waitFor(() => expect(setPrometheusInstance).toHaveBeenCalledWith("node-b"));
  });

  it("persists null when 'All nodes' is reselected", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ["node-a"] })) as never);
    render(<InstanceSelect className="input" current="node-a" />);
    await screen.findByRole("option", { name: "node-a" });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "" } });
    await waitFor(() => expect(setPrometheusInstance).toHaveBeenCalledWith(null));
  });

  it("renders nothing until instances are discovered", () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => [] })) as never);
    const { container } = render(<InstanceSelect className="input" current={null} />);
    expect(container.querySelector("select")).toBeNull();
  });
});

describe("BeszelSystemSelect", () => {
  it("loads systems by id and persists the selection", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => [
      { id: "sys1", name: "Hub", status: "up" },
      { id: "sys2", name: "Node 2", status: "up" },
    ] })) as never);
    render(<BeszelSystemSelect className="input" current={null} />);
    expect(await screen.findByRole("option", { name: "Node 2" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Beszel system" }), { target: { value: "sys2" } });
    await waitFor(() => expect(setBeszelSystem).toHaveBeenCalledWith("sys2"));
  });
});
