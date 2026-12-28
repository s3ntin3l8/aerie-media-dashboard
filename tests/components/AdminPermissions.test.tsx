import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => refresh }));
vi.mock("@/app/(portal)/admin/permission-actions", () => ({
  getPermissions: vi.fn(),
  setSectionLevel: vi.fn(),
  addGroup: vi.fn(),
  removeGroup: vi.fn(),
  setFallbackGroup: vi.fn(),
}));

import { AdminPermissions } from "@/components/views/admin/AdminPermissions";
import { addGroup, getPermissions, removeGroup, setFallbackGroup, setSectionLevel } from "@/app/(portal)/admin/permission-actions";
import { NO_LEVELS } from "@/lib/auth/sections";
import type { PermissionsData } from "@/lib/admin/permissions";

const data: PermissionsData = {
  adminGroup: { name: "admins", label: "Admins" },
  groups: [
    { name: "friends", label: "Friends", builtin: true, levels: { ...NO_LEVELS, library: "read" } },
    { name: "media-helpers", label: null, builtin: false, levels: { ...NO_LEVELS } },
  ],
  fallbackGroup: null,
};

const choice = (name: string) => screen.getByRole("radiogroup", { name });
const radio = (group: string, level: string) => within(choice(group)).getByRole("radio", { name: level }) as HTMLInputElement;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPermissions).mockResolvedValue(data);
  for (const f of [setSectionLevel, addGroup, removeGroup, setFallbackGroup]) vi.mocked(f).mockResolvedValue({ ok: true });
});

describe("AdminPermissions desktop", () => {
  it("shows one column per group, the admin group as fixed and no write for streams", async () => {
    render(<AdminPermissions isMobile={false} />);
    await screen.findByRole("table");
    expect(screen.getAllByRole("columnheader")).toHaveLength(4);
    expect(screen.getByText("Write everywhere")).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: /for Admins/ })).toBeNull();
    expect(radio("Library for Friends", "Read").checked).toBe(true);
    expect(within(choice("Streams for Friends")).getAllByRole("radio")).toHaveLength(2);
    expect(within(choice("System for media-helpers")).getAllByRole("radio")).toHaveLength(3);
  });

  it("saves a level, then re-reads what is stored and refreshes", async () => {
    render(<AdminPermissions isMobile={false} />);
    await screen.findByRole("table");
    vi.mocked(getPermissions).mockResolvedValue({ ...data, groups: [{ ...data.groups[0], levels: { ...NO_LEVELS, library: "write" } }, data.groups[1]] });
    fireEvent.click(radio("Library for Friends", "Write"));
    expect(setSectionLevel).toHaveBeenCalledWith("friends", "library", "write");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(getPermissions).toHaveBeenCalledTimes(2);
    expect(radio("Library for Friends", "Write").checked).toBe(true);
  });

  it.each([
    ["is rejected", () => vi.mocked(setSectionLevel).mockResolvedValue({ ok: false, error: "That group no longer exists." }), "That group no longer exists."],
    ["throws", () => vi.mocked(setSectionLevel).mockRejectedValue(new Error("x")), "The change couldn't be saved. Reload the page and try again."],
  ])("shows the reason and returns to the stored value when a save %s", async (_, arrange, message) => {
    arrange();
    render(<AdminPermissions isMobile={false} />);
    await screen.findByRole("table");
    fireEvent.click(radio("Library for Friends", "Write"));
    expect((await screen.findByRole("alert")).textContent).toContain(message);
    expect(radio("Library for Friends", "Read").checked).toBe(true);
  });

  it("takes back only the failed change while another save is still in flight", async () => {
    let finish: (r: { ok: true }) => void = () => {};
    vi.mocked(setSectionLevel)
      .mockResolvedValueOnce({ ok: false, error: "That group no longer exists." })
      .mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    render(<AdminPermissions isMobile={false} />);
    await screen.findByRole("table");
    fireEvent.click(radio("Library for Friends", "Write"));
    fireEvent.click(radio("System for Friends", "Read"));
    await screen.findByRole("alert");
    expect(radio("Library for Friends", "Read").checked).toBe(true);
    expect(radio("System for Friends", "Read").checked).toBe(true);
    finish({ ok: true });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("ignores a failed read that a later save has made stale", async () => {
    let failRead: (e: Error) => void = () => {};
    render(<AdminPermissions isMobile={false} />);
    await screen.findByRole("table");
    vi.mocked(getPermissions)
      .mockReturnValueOnce(new Promise((_, reject) => (failRead = reject)))
      .mockResolvedValue(data);
    fireEvent.click(radio("Library for Friends", "Write"));
    await waitFor(() => expect(getPermissions).toHaveBeenCalledTimes(2));
    fireEvent.click(radio("System for Friends", "Read"));
    await waitFor(() => expect(getPermissions).toHaveBeenCalledTimes(3));
    await act(async () => failRead(new Error("late")));
    expect(screen.queryByText(/Couldn’t load/)).toBeNull();
  });

  it("sets and clears the fallback group", async () => {
    vi.mocked(getPermissions).mockResolvedValueOnce(data).mockResolvedValue({ ...data, fallbackGroup: "friends" });
    render(<AdminPermissions isMobile={false} />);
    const select = (await screen.findByLabelText("People in none of these groups")) as HTMLSelectElement;
    expect(select.value).toBe("");
    fireEvent.change(select, { target: { value: "friends" } });
    expect(setFallbackGroup).toHaveBeenCalledWith("friends");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    fireEvent.change(select, { target: { value: "" } });
    expect(setFallbackGroup).toHaveBeenLastCalledWith(null);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  });

  it("adds a group, keeping the typed name only when it fails", async () => {
    vi.mocked(addGroup).mockResolvedValueOnce({ ok: false, error: "That group is already listed." });
    render(<AdminPermissions isMobile={false} />);
    const input = (await screen.findByLabelText("New group name")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "crew" } });
    fireEvent.click(screen.getByRole("button", { name: /Add group/ }));
    await screen.findByText("That group is already listed.");
    expect(input.value).toBe("crew");
    fireEvent.click(screen.getByRole("button", { name: /Add group/ }));
    await waitFor(() => expect(input.value).toBe(""));
    expect(addGroup).toHaveBeenLastCalledWith("crew");
  });

  it("asks before removing, and offers no removal for built-in groups", async () => {
    render(<AdminPermissions isMobile={false} />);
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "Remove group friends" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove group media-helpers" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(removeGroup).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove group media-helpers" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove media-helpers" }));
    await waitFor(() => expect(removeGroup).toHaveBeenCalledWith("media-helpers"));
  });

  it("offers a retry when the read fails", async () => {
    vi.mocked(getPermissions).mockRejectedValueOnce(new Error("boom"));
    render(<AdminPermissions isMobile={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeTruthy();
    expect(screen.queryByText(/Couldn’t load/)).toBeNull();
  });
});

describe("AdminPermissions phone", () => {
  it("picks a group first, then lists the sections for it", async () => {
    render(<AdminPermissions isMobile />);
    await screen.findByRole("radiogroup", { name: "Group" });
    expect(screen.queryByRole("table")).toBeNull();
    expect(radio("Library for Friends", "Read").checked).toBe(true);
    fireEvent.click(radio("Group", "media-helpers"));
    expect(screen.queryByRole("radiogroup", { name: "Library for Friends" })).toBeNull();
    fireEvent.click(radio("System for media-helpers", "Read"));
    expect(setSectionLevel).toHaveBeenCalledWith("media-helpers", "system", "read");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("shows the admin group as fixed", async () => {
    render(<AdminPermissions isMobile />);
    await screen.findByRole("radiogroup", { name: "Group" });
    fireEvent.click(radio("Group", "Admins"));
    expect(screen.getByText(/Write everywhere/)).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: /Library for/ })).toBeNull();
  });
});
