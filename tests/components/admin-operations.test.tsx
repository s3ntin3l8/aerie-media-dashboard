import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/app/(portal)/admin/operations-actions", () => ({ getOperations: vi.fn() }));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => ({ allServices: [{ id: "plex", name: "Plex Server" }] }),
}));

import { AdminOperations } from "@/components/views/admin/AdminOperations";
import { getOperations } from "@/app/(portal)/admin/operations-actions";

const base = { at: new Date("2026-10-15T10:00:00Z"), userId: "u1", userName: "Ada", target: null, error: null, ok: true };

beforeEach(() => vi.clearAllMocks());

describe.each([["desktop", false], ["mobile", true]])("AdminOperations (%s)", (_, isMobile) => {
  it("renders a row per entry with person, service, target and result", async () => {
    vi.mocked(getOperations).mockResolvedValue([
      { ...base, id: 2, action: "Scan library", serviceId: "plex", target: "Library 1" },
      { ...base, id: 1, action: "Restart container", serviceId: "gone", ok: false, error: "Container not found" },
    ]);
    render(<AdminOperations isMobile={isMobile} />);
    expect(await screen.findByText("Scan library")).toBeTruthy();
    expect(screen.getByText(/Plex Server/)).toBeTruthy();
    expect(screen.getByText(/Library 1/)).toBeTruthy();
    expect(screen.getByText(/gone/)).toBeTruthy();
    expect(screen.getAllByText(/Ada/)).toHaveLength(2);
    expect(screen.getByText("Succeeded")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getByText("Container not found")).toBeTruthy();
  });

  it("shows an empty state", async () => {
    vi.mocked(getOperations).mockResolvedValue([]);
    render(<AdminOperations isMobile={isMobile} />);
    expect(await screen.findByText("No operations recorded yet.")).toBeTruthy();
  });
});

describe("AdminOperations failure", () => {
  it("says so when the read fails", async () => {
    vi.mocked(getOperations).mockRejectedValue(new Error("boom"));
    render(<AdminOperations isMobile={false} />);
    expect(await screen.findByText("Couldn’t load operations.")).toBeTruthy();
  });
});
