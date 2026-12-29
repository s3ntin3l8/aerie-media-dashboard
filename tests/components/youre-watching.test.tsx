import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { NO_LEVELS } from "@/lib/auth/sections";

const data = vi.hoisted(() => ({ nowPlaying: [] as unknown[] }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: { ...NO_LEVELS, library: "read" } }) }));

import { YoureWatching } from "@/components/views/discover/YoureWatching";

const stream = (id: string, portalUser: string | undefined, over: Record<string, unknown> = {}) => ({ id, title: `Title ${id}`, kind: "movie", pos: 0.42, portalUser, ...over });

describe("YoureWatching", () => {
  it("shows the person's own streams with their progress, and nobody else's", () => {
    data.nowPlaying = [stream("mine", "me", { art: "/api/artwork?svc=s1&ref=%2Fa" }), stream("theirs", "sam"), stream("unknown", undefined)];
    const { container } = render(<YoureWatching userId="me" />);
    expect(screen.getByRole("region", { name: "You're watching" })).toHaveTextContent("Title mine");
    expect(screen.getByRole("progressbar", { name: "Title mine: progress" })).toHaveAttribute("aria-valuenow", "42");
    expect(container.querySelector("img")).toHaveAttribute("src", "/api/artwork?svc=s1&ref=%2Fa");
    expect(screen.queryByText(/Title theirs|Title unknown/)).toBeNull();
    // No id, no page: the name stays plain text.
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("is gone when the stream has ended", () => {
    data.nowPlaying = [stream("mine", "me")];
    const { container, rerender } = render(<YoureWatching userId="me" />);
    data.nowPlaying = [];
    rerender(<YoureWatching userId="me" />);
    expect(container).toBeEmptyDOMElement();
  });
});
