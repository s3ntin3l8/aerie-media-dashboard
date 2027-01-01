import { describe, it, expect, vi, beforeEach, onTestFinished } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";

// Admin → Services → Server figures: which source and which server.
const actions = vi.hoisted(() => ({
  setMetricsSource: vi.fn(async () => {}),
  setPrometheusInstance: vi.fn(async () => {}),
  setBeszelSystem: vi.fn(async () => {}),
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/app/(portal)/admin/actions", () => actions);
vi.mock("@/components/portal/DataProvider", () => {
  const useData = vi.fn();
  return { useData, useSnapshot: (pick: (s: unknown) => unknown) => pick(useData()), useRefresh: () => refresh };
});

import { useData } from "@/components/portal/DataProvider";
import { AdminMetrics } from "@/components/views/admin/AdminMetrics";

const seed = (over: Record<string, unknown> = {}) =>
  vi.mocked(useData).mockReturnValue({
    metrics: { instance: null }, metricsSource: "prometheus", prometheusConfigured: true, beszelConfigured: false, beszelSystemId: null, ...over,
  } as never);
const source = () => screen.getByRole("combobox", { name: "Source of the server figures" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
    json: async () => (url.includes("beszel") ? [{ id: "s1", name: "tower", status: "up" }] : ["node-a:9100"]),
  })) as never);
});

describe("AdminMetrics", () => {
  it("says what to add when there is no source", () => {
    seed({ prometheusConfigured: false });
    render(<AdminMetrics />);
    expect(screen.getByText(/Add Prometheus or Beszel/)).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("offers Prometheus' servers, and saves the choice", async () => {
    seed();
    render(<AdminMetrics />);
    expect(source()).toHaveValue("prometheus");
    const server = await screen.findByRole("combobox", { name: "Prometheus node" });
    expect(screen.getByRole("option", { name: "All servers" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Beszel" })).not.toBeInTheDocument();
    fireEvent.change(server, { target: { value: "node-a:9100" } });
    await waitFor(() => expect(actions.setPrometheusInstance).toHaveBeenCalledWith("node-a:9100"));
  });

  it("changes the source when both are set up", async () => {
    seed({ beszelConfigured: true });
    render(<AdminMetrics />);
    fireEvent.change(source(), { target: { value: "beszel" } });
    await waitFor(() => expect(actions.setMetricsSource).toHaveBeenCalledWith("beszel"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("offers Beszel's systems when Beszel is the source", async () => {
    seed({ metricsSource: "beszel", prometheusConfigured: false, beszelConfigured: true });
    render(<AdminMetrics />);
    expect(source()).toHaveValue("beszel");
    fireEvent.change(await screen.findByRole("combobox", { name: "Beszel system" }), { target: { value: "s1" } });
    await waitFor(() => expect(actions.setBeszelSystem).toHaveBeenCalledWith("s1"));
  });

  it("says when the source in use isn't set up", () => {
    seed({ prometheusConfigured: false, beszelConfigured: true });
    render(<AdminMetrics />);
    expect(screen.getByText("Prometheus isn’t set up.")).toBeInTheDocument();
  });

  const watchScroll = () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    onTestFinished(() => {
      window.location.hash = "";
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });
    return scroll;
  };

  it("is scrolled into view when System links to it", () => {
    const scroll = watchScroll();
    seed();
    window.location.hash = "#server-figures";
    const { container } = render(<AdminMetrics />);
    expect(scroll.mock.contexts).toEqual([container.querySelector("#server-figures")]);
  });

  it("stays where it is on a plain visit", () => {
    const scroll = watchScroll();
    seed();
    render(<AdminMetrics />);
    expect(scroll).not.toHaveBeenCalled();
  });
});
