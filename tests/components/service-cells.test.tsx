import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { KeepAliveCell, RouteHealthBadge } from "@/components/views/shared";
import type { Service, TraefikRoute } from "@/lib/types";

// Minimal factories — only the fields the cells read matter.
const svc = (o: Partial<Service> = {}): Service =>
  ({ id: "x", name: "X", scheme: "https", embeddable: true, keepAlive: true, ...o }) as Service;
const route = (o: Partial<TraefikRoute> = {}): TraefikRoute =>
  ({ serviceId: "x", router: "x@docker", rule: "", hosts: ["x.test"], status: "enabled", tls: true, forwardAuth: false, middlewares: [], serverStatus: "up", ...o }) as TraefikRoute;

describe("KeepAliveCell", () => {
  it("renders nothing for a service that isn't kept alive", () => {
    const { container } = render(<KeepAliveCell service={svc({ keepAlive: false })} live={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("tells a flagged service from one that is running now", () => {
    const { rerender } = render(<KeepAliveCell service={svc()} live={false} />);
    expect(screen.getByText("keep-alive")).toHaveAttribute("title", expect.stringMatching(/persists in the background/i));
    rerender(<KeepAliveCell service={svc()} live />);
    expect(screen.getByTitle(/running in the background now/i)).toHaveTextContent("live");
  });
});

describe("RouteHealthBadge", () => {
  it("says nothing about a healthy route", () => {
    const { container } = render(<RouteHealthBadge route={route()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("names the router and its node when the backend is down", () => {
    render(<RouteHealthBadge route={route({ serverStatus: "down", instance: "node-02" })} />);
    expect(screen.getByText("route")).toHaveAttribute("title", "router enabled, backend down — x@docker · node node-02");
  });

  it("flags a router with a warning", () => {
    render(<RouteHealthBadge route={route({ status: "warning" })} />);
    expect(screen.getByTitle(/router warning/)).toBeInTheDocument();
  });
});
