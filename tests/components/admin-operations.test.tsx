import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/app/(portal)/admin/operations-actions", () => ({ getOperations: vi.fn() }));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => ({ allServices: [{ id: "plex", name: "Plex Server" }, { id: "bazarr", name: "Bazarr" }], users: [{ id: "u1", role: "admin" }] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ allServices: [{ id: "plex", name: "Plex Server" }, { id: "bazarr", name: "Bazarr" }], users: [{ id: "u1", role: "admin" }] }),
}));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: vi.fn() }) }));

import { AdminOperations } from "@/components/views/admin/AdminOperations";
import { getOperations } from "@/app/(portal)/admin/operations-actions";
import { resetZone, setZone } from "../zone";

const base = { userId: "u1", userName: "Ada", target: null, error: null, ok: true, serviceId: "plex", action: "Scan library" };
const entry = (id: number, at: string, over: Partial<typeof base> | Record<string, unknown> = {}) => ({ ...base, id, at: new Date(at), ...over });
const page = (entries: ReturnType<typeof entry>[], more = false) => ({
  entries, more, people: [{ id: "u1", name: "Ada" }, { id: "u2", name: "Bo" }], services: ["plex", "gone"],
});
const sentences = () => Array.from(document.querySelectorAll(".activity-sentence"), (p) => p.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-15T10:00:00Z") });
  setZone("UTC");
});
afterEach(() => {
  resetZone();
  vi.useRealTimers();
});

describe.each([["desktop", false], ["phone", true]])("AdminOperations (%s)", (_, isMobile) => {
  it("reads each entry as a sentence with time, service and result", async () => {
    vi.mocked(getOperations).mockResolvedValue(page([
      entry(4, "2026-10-15T09:42:00Z", { action: "approve request", target: "Copper Hollow" }),
      entry(3, "2026-10-15T09:00:00Z", { action: "Restart container", serviceId: "bazarr", ok: false, error: "No such container" }),
      entry(2, "2026-10-15T08:00:00Z", { action: "Frobnicate", serviceId: "gone", target: "request 5" }),
      entry(1, "2026-10-15T07:00:00Z", { action: "Optimize database" }),
    ]));
    render(<AdminOperations isMobile={isMobile} />);
    await screen.findByText("Copper Hollow");
    expect(sentences()).toEqual([
      "Ada approved a request: Copper Hollow",
      "Ada restarted the container: Bazarr",
      // An action without words of its own, on a service that is gone.
      "Ada Frobnicate: request 5",
      "Ada optimized the database",
    ]);
    expect(screen.getAllByText(/09:42/)).toHaveLength(1);
    expect(screen.getAllByText(/gone/).length).toBeGreaterThan(0);
    expect(screen.getByText("No such container")).toBeTruthy();
    expect(screen.getByText(/Didn’t work\.?/, { selector: isMobile ? ".activity-failed span" : "strong" })).toBeTruthy();
    expect(screen.queryAllByText("Done")).toHaveLength(isMobile ? 0 : 3);
    expect(document.querySelectorAll("table")).toHaveLength(isMobile ? 0 : 1);
  });

  it("asks the server with the chosen filters", async () => {
    vi.mocked(getOperations).mockResolvedValue(page([entry(1, "2026-10-15T07:00:00Z")]));
    render(<AdminOperations isMobile={isMobile} />);
    await screen.findByRole("heading", { name: "Today" });
    fireEvent.click(screen.getByRole("button", { name: "Didn’t work" }));
    if (isMobile) fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Person" }), { target: { value: "u2" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Service" }), { target: { value: "plex" } });
    expect(vi.mocked(getOperations)).toHaveBeenLastCalledWith({ failed: true, userId: "u2", serviceId: "plex", before: undefined });
    expect(within(screen.getByRole("combobox", { name: "Service" })).getAllByRole("option").map((o) => o.textContent))
      .toEqual(["Every service", "gone", "Plex Server"]);
    if (isMobile) {
      fireEvent.click(screen.getByRole("button", { name: "Done" }));
      expect(screen.queryByRole("combobox")).toBeNull();
      expect(screen.getByRole("button", { name: "Filter (2)" })).toBeTruthy();
    }
  });
});

describe("AdminOperations", () => {
  it("groups by the day in the viewer's own zone", async () => {
    setZone("Pacific/Auckland"); // UTC+13: 10:00Z is already 23:00, and 11:30Z yesterday was today
    vi.mocked(getOperations).mockResolvedValue(page([
      entry(4, "2026-10-14T11:30:00Z"),
      entry(3, "2026-10-14T10:30:00Z"),
      entry(2, "2026-10-12T00:00:00Z"),
      entry(1, "2025-03-01T00:00:00Z"),
    ]));
    render(<AdminOperations isMobile={false} />);
    await screen.findByRole("heading", { name: "Today" });
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Today", "Yesterday", "12 October", "1 March 2025"]);
    expect(screen.getByText("00:30")).toBeTruthy();
  });

  it("loads older entries on request, and says when that fails", async () => {
    vi.mocked(getOperations).mockResolvedValueOnce(page([entry(9, "2026-10-15T07:00:00Z", { target: "new" })], true));
    render(<AdminOperations isMobile={false} />);
    vi.mocked(getOperations).mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(await screen.findByRole("button", { name: "Show older" }));
    expect(await screen.findByText("Couldn’t load older entries.")).toBeTruthy();
    vi.mocked(getOperations).mockResolvedValueOnce(page([entry(8, "2026-10-15T06:00:00Z", { target: "old" })]));
    fireEvent.click(screen.getByRole("button", { name: "Show older" }));
    await screen.findByText("old");
    expect(vi.mocked(getOperations)).toHaveBeenLastCalledWith(expect.objectContaining({ before: 9 }));
    expect(screen.getByText("new")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
  });

  it("drops an answer to filters that have changed since", async () => {
    let late!: (p: ReturnType<typeof page>) => void;
    vi.mocked(getOperations).mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    render(<AdminOperations isMobile={false} />);
    vi.mocked(getOperations).mockResolvedValueOnce(page([]));
    fireEvent.click(screen.getByRole("button", { name: "Didn’t work" }));
    await screen.findByText("Nothing matches these filters.");
    late(page([entry(1, "2026-10-15T07:00:00Z")]));
    await Promise.resolve();
    expect(screen.getByText("Nothing matches these filters.")).toBeTruthy();
  });

  it("shows an empty log", async () => {
    vi.mocked(getOperations).mockResolvedValue(page([]));
    render(<AdminOperations isMobile={false} />);
    expect(await screen.findByText("Nothing has been changed from Aerie yet.")).toBeTruthy();
  });

  it("says so when the read fails", async () => {
    vi.mocked(getOperations).mockRejectedValue(new Error("boom"));
    render(<AdminOperations isMobile={false} />);
    expect(await screen.findByText("Couldn’t load the activity.")).toBeTruthy();
  });
});
