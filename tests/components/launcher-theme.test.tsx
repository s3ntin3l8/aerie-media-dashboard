import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import React from "react";

let theme: "light" | "dark" = "dark";
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ theme, modalOpen: false, paletteOpen: false }),
}));
// See launcher-keepalive.test.tsx: these pull in server-only modules.
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));

import { ServiceView } from "@/components/views/Launcher";
import type { Service } from "@/lib/types";

const sonarr = { id: "sonarr", name: "Sonarr", cat: "automation", host: "sonarr.example.com", scheme: "https", embeddable: true } as Service;

describe("ServiceView — the embedded app follows Aerie's theme", () => {
  it.each(["light", "dark"] as const)("gives the iframe color-scheme %s", (t) => {
    theme = t;
    const { container } = render(<ServiceView s={sonarr} />);
    expect(container.querySelector("iframe")!.style.colorScheme).toBe(t);
  });

  it("changes it on the same iframe, without loading the app again", () => {
    theme = "dark";
    const { container, rerender } = render(<ServiceView s={sonarr} />);
    const frame = container.querySelector("iframe")!;
    const src = frame.getAttribute("src");

    theme = "light";
    rerender(<ServiceView s={{ ...sonarr }} />);

    expect(container.querySelector("iframe")).toBe(frame);
    expect(frame.getAttribute("src")).toBe(src);
    expect(frame.style.colorScheme).toBe("light");
  });
});
