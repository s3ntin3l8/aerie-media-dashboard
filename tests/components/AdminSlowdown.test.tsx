import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";

// Admin → Services → Download speed.
const actions = vi.hoisted(() => ({ getSlowdown: vi.fn(), setSlowdown: vi.fn() }));
vi.mock("@/app/(portal)/admin/actions", () => actions);

import { AdminSlowdown } from "@/components/views/admin/AdminSlowdown";

const seed = (clients = { nzbget: true, qbittorrent: true }) => actions.getSlowdown.mockResolvedValue({ on: false, nzbgetKbps: 5000, clients });
const box = () => screen.findByRole("checkbox", { name: "Slow down downloads while someone watches from outside" });

beforeEach(() => {
  vi.clearAllMocks();
  actions.setSlowdown.mockResolvedValue({ removed: true });
});

describe("AdminSlowdown", () => {
  it("is not shown without a download client", async () => {
    seed({ nzbget: false, qbittorrent: false });
    const { container } = render(<AdminSlowdown />);
    await waitFor(() => expect(actions.getSlowdown).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("is off, and turns on and off", async () => {
    seed();
    render(<AdminSlowdown />);
    expect(await box()).not.toBeChecked();
    fireEvent.click(await box());
    await waitFor(async () => expect(await box()).toBeChecked());
    expect(actions.setSlowdown).toHaveBeenCalledWith(true, 5000);
    expect(screen.getByText("Saved.")).toBeInTheDocument();
  });

  it("saves the NZBGet limit, and says when a limit is still there", async () => {
    seed();
    actions.setSlowdown.mockResolvedValue({ removed: false });
    render(<AdminSlowdown />);
    fireEvent.change(await screen.findByRole("spinbutton", { name: "Limit for NZBGet, in KB per second" }), { target: { value: "800" } });
    fireEvent.click(screen.getByRole("button", { name: "Save limit" }));
    expect(await screen.findByText(/Aerie keeps trying/)).toBeInTheDocument();
    expect(actions.setSlowdown).toHaveBeenCalledWith(false, 800);
  });

  it("asks for no limit with qBittorrent alone, and says when saving failed", async () => {
    seed({ nzbget: false, qbittorrent: true });
    actions.setSlowdown.mockRejectedValue(new Error("no"));
    render(<AdminSlowdown />);
    fireEvent.click(await box());
    expect(await screen.findByText("That couldn’t be saved.")).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(screen.getByText(/alternative speed limits/)).toBeInTheDocument();
  });
});
