import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { render } from "../messages";
import React from "react";

// Restarting a container (issue #41): a button in the service's header gated on `canRestart`, a
// confirm dialog, and what it reports back.
const actions = vi.hoisted(() => ({ restartServiceContainer: vi.fn(async () => undefined) }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/app/(portal)/admin/actions", () => actions);
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => refresh }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: vi.fn() }) }));

import { ServiceHeader } from "@/components/views/admin/service/ServiceHeader";
import type { Service } from "@/lib/types";

const mkSvc = (over: Partial<Service> = {}) => ({
  id: "tautulli", name: "Tautulli", cat: "monitor", icon: "dns", host: "t.test", scheme: "https",
  status: "up", uptime: 99, ms: 5, beats: [], active: true, embeddable: true, keepAlive: false, hasSecret: true,
  canRestart: true, containerName: "tautulli", ...over,
}) as Service;
const onMessage = vi.fn();
const header = (over: Partial<Service> = {}) => {
  const service = mkSvc(over);
  return render(<ServiceHeader service={service} logo={service} lokiConfigured={false} onMessage={onMessage} />);
};
const open = () => fireEvent.click(screen.getByRole("button", { name: "Restart" }));
const confirm = () => fireEvent.click(screen.getAllByRole("button", { name: /Restart$/ }).at(-1)!);

beforeEach(() => vi.clearAllMocks());

describe("restarting a service's container", () => {
  it("has no button for a service that can't be restarted", () => {
    header({ canRestart: false });
    expect(screen.queryByRole("button", { name: "Restart" })).not.toBeInTheDocument();
  });

  it("asks first, then calls the action and refreshes", async () => {
    header();
    open();
    expect(screen.getByText("Restart Tautulli?")).toBeInTheDocument();
    expect(actions.restartServiceContainer).not.toHaveBeenCalled();
    confirm();
    await waitFor(() => expect(actions.restartServiceContainer).toHaveBeenCalledWith("tautulli"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("names the service's id when no container name is stored", () => {
    header({ id: "sonarr", name: "Sonarr", containerName: undefined });
    open();
    expect(screen.getByText("sonarr")).toBeInTheDocument();
  });

  it.each([
    ["Cancel", () => fireEvent.click(screen.getByText("Cancel"))],
    ["Escape", () => fireEvent.keyDown(window, { key: "Escape" })],
  ])("%s closes the dialog without restarting", (_how, close) => {
    header();
    open();
    close();
    expect(screen.queryByText("Restart Tautulli?")).not.toBeInTheDocument();
    expect(actions.restartServiceContainer).not.toHaveBeenCalled();
  });

  it("passes on why a restart failed", async () => {
    actions.restartServiceContainer.mockRejectedValueOnce(new Error("Portainer is not configured"));
    header();
    open();
    confirm();
    await waitFor(() => expect(onMessage).toHaveBeenCalledWith("Portainer is not configured", "failed"));
  });
});
