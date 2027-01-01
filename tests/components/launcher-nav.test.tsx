import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";

// ServiceView has no bar: the app's name and tools are the shell's.

vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({
    
    paletteOpen: false, modalOpen: false, favorites: [],
    toggleFavorite: vi.fn(), user: { name: "tester", email: "t@e" }, oidc: true,
  }),
}));
vi.mock("@/app/(portal)/admin/actions", () => ({}));
vi.mock("@/components/hooks/useEmbedProbe", () => ({
  useEmbedProbe: () => ({
    embedState: "ok", badge: { label: "EMBED", color: "green" },
    onLoad: vi.fn(), onError: vi.fn(), reload: vi.fn(), reloadKey: 0,
  }),
}));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ nowPlaying: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ nowPlaying: [] }) }));

import { ServiceView } from "@/components/views/Launcher";

const svc = {
  id: "sonarr", name: "Sonarr", cat: "automation", icon: "dns",
  host: "sonarr.test", scheme: "https", embeddable: true, active: true,
  keepAlive: false, version: "1", status: "up", uptime: 100, ms: 1, beats: [], note: "",
} as never;

describe("ServiceView — no bar", () => {
  it("draws no bar of its own on desktop", () => {
    render(<ServiceView s={svc} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByText("https://sonarr.test")).toBeNull();
  });
});
