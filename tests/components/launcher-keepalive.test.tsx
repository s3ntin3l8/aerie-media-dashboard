import { describe, it, expect, vi, beforeEach } from "vitest";
import { levelsFor } from "../levels";
import { render } from "@testing-library/react";
import React from "react";

// Only mock the data layer — NOT @/components/views/Launcher (we test its real ServiceViewById).
vi.mock("@/components/portal/DataProvider", () => {
  const useData = vi.fn();
  return { useData, useSnapshot: (pick: (s: unknown) => unknown) => pick(useData()) };
});
// The real PortalProvider imports @/app/(portal)/actions → next-auth → next/server, which doesn't
// resolve under jsdom. ServiceViewById's tested paths don't use usePortal, so stub it out.
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ levels: levelsFor("admin"), favorites: [], toggleFavorite: vi.fn(), setModalOpen: vi.fn(), modalOpen: false, paletteOpen: false }),
}));
// Launcher → panels imports a server action; the real actions module pulls in lib/db/client
// (`import "server-only"`), unresolvable under jsdom. Stub it.
vi.mock("@/app/(portal)/admin/actions", () => ({}));

import { useData } from "@/components/portal/DataProvider";
import { ServiceViewById } from "@/components/views/Launcher";

describe("ServiceViewById — keep-alive deferral", () => {
  beforeEach(() => vi.mocked(useData).mockReset());

  it("renders nothing for an embeddable service (EmbedHost owns it)", () => {
    vi.mocked(useData).mockReturnValue({
      services: [{ id: "sonarr", embeddable: true, keepAlive: false }],
    } as never);
    const { container } = render(<ServiceViewById serviceId="sonarr" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the not-found state for an unknown service id", () => {
    vi.mocked(useData).mockReturnValue({ services: [] } as never);
    const { container } = render(<ServiceViewById serviceId="nope" />);
    expect(container.textContent).toContain("Page not found");
  });
});

describe("ServiceViewById — the tab's title", () => {
  const services = [{ id: "sonarr", name: "Sonarr", embeddable: true }];

  it.each([
    ["sonarr", "Sonarr · AERIE"],
    // One that isn't in this person's list stays unnamed.
    ["radarr", "App · AERIE"],
  ])("%s gives %s", (serviceId, title) => {
    document.head.innerHTML = "<title>App · AERIE</title>";
    vi.mocked(useData).mockReturnValue({ services } as never);
    render(<ServiceViewById serviceId={serviceId} />);
    expect(document.title).toBe(title);
  });
});
