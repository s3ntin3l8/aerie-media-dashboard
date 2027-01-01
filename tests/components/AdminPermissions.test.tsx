import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const refresh = vi.hoisted(() => vi.fn());
const snap = vi.hoisted(() => ({ allServices: [] as object[], visibility: [] as { serviceId: string; groupName: string; visible: boolean }[] }));
const portal = vi.hoisted(() => ({ toggleRole: vi.fn(), setModalOpen: vi.fn() }));
const push = vi.hoisted(() => vi.fn());
const phone = vi.hoisted(() => ({ is: false }));
vi.mock("@/components/portal/DataProvider", () => ({
  useRefresh: () => refresh,
  useData: () => ({ ...snap }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ ...snap }),
  usePatchData: () => (patch: (s: typeof snap) => typeof snap) => {
    snap.visibility = patch(snap).visibility;
  },
}));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => phone.is }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/views/admin/AdminParts", () => ({ AdminParts: () => null }));
vi.mock("@/components/ServiceLogo", () => ({ ServiceLogo: () => null }));
vi.mock("@/app/(portal)/admin/actions", () => ({ setVisibility: vi.fn() }));
vi.mock("@/app/(portal)/admin/permission-actions", () => ({
  getPermissions: vi.fn(),
  setSectionLevel: vi.fn(),
  addGroup: vi.fn(),
  removeGroup: vi.fn(),
  setFallbackGroup: vi.fn(),
}));

import { AdminPermissions } from "@/components/views/admin/AdminPermissions";
import { PermissionsView } from "@/components/views/admin/PermissionsView";
import { setVisibility } from "@/app/(portal)/admin/actions";
import { addGroup, getPermissions, removeGroup, setFallbackGroup, setSectionLevel } from "@/app/(portal)/admin/permission-actions";
import { NO_LEVELS } from "@/lib/auth/sections";
import type { PermissionsData } from "@/lib/admin/permissions";

const data: PermissionsData = {
  groups: [
    { name: "friends", label: "Friends", builtin: true, levels: { ...NO_LEVELS, library: "read" } },
    { name: "media-helpers", label: null, builtin: false, levels: { ...NO_LEVELS } },
  ],
  fallbackGroup: null,
};

const service = (id: string, name: string, cat: string, active = true) => ({ id, name, cat, icon: "dns", active });
const SERVICES = [
  service("plex", "Plex", "stream"),
  service("sonarr", "Sonarr", "automation"),
  service("overseerr", "Overseerr", "request"),
  service("jellyfin", "Jellyfin", "stream", false),
];

const Page = ({ isMobile = false, adding = false, onCloseAdd = () => {} }) => <AdminPermissions isMobile={isMobile} adding={adding} onCloseAdd={onCloseAdd} />;
const appsOf = (group: string) => within(screen.getByRole("list", { name: `Apps of ${group}` })).getAllByRole("listitem").map((li) => li.textContent);
const choose = async (group: string) => fireEvent.click(await screen.findByRole("button", { name: `Choose apps for ${group}` }));
const appSwitch = (name: RegExp) => screen.getByRole("switch", { name });
const isOn = (name: RegExp) => appSwitch(name).getAttribute("aria-checked") === "true";

const choice = (name: string) => screen.getByRole("radiogroup", { name });
const radio = (group: string, level: string) => within(choice(group)).getByRole("radio", { name: level }) as HTMLInputElement;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPermissions).mockResolvedValue(data);
  vi.mocked(setVisibility).mockResolvedValue(undefined);
  phone.is = false;
  snap.allServices = SERVICES;
  snap.visibility = [{ serviceId: "sonarr", groupName: "media-helpers", visible: true }];
  for (const f of [setSectionLevel, addGroup, removeGroup, setFallbackGroup]) vi.mocked(f).mockResolvedValue({ ok: true });
});

describe("AdminPermissions desktop", () => {
  it("shows one column per group, none for admins and no write for streams", async () => {
    render(<Page />);
    await screen.findByRole("table");
    expect(screen.getAllByRole("columnheader")).toHaveLength(3);
    expect(screen.queryByRole("radiogroup", { name: /for Admins/ })).toBeNull();
    const library = screen.getByRole("rowheader", { name: /^Library/ });
    expect(within(library).getByText("Read:").parentElement?.textContent).toBe("Read: See what’s here and in which quality");
    expect(within(library).getByText("Write:").parentElement?.textContent).toBe("Write: Add, replace and delete titles");
    expect(within(screen.getByRole("rowheader", { name: /^Streams/ })).queryByText("Write:")).toBeNull();
    expect(radio("Library for Friends", "Read").checked).toBe(true);
    expect(within(choice("Streams for Friends")).getAllByRole("radio")).toHaveLength(2);
    expect(within(choice("System for media-helpers")).getAllByRole("radio")).toHaveLength(3);
  });

  it("saves a level, then re-reads what is stored and refreshes", async () => {
    render(<Page />);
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
    render(<Page />);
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
    render(<Page />);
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
    render(<Page />);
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
    render(<Page />);
    const select = (await screen.findByLabelText(/^People in none of these groups/)) as HTMLSelectElement;
    expect(select.value).toBe("");
    fireEvent.change(select, { target: { value: "friends" } });
    expect(setFallbackGroup).toHaveBeenCalledWith("friends");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    fireEvent.change(select, { target: { value: "" } });
    expect(setFallbackGroup).toHaveBeenLastCalledWith(null);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  });

  it("adds a group, keeping the dialog and the typed name only when it fails", async () => {
    vi.mocked(addGroup).mockResolvedValueOnce({ ok: false, error: "That group is already listed." });
    const onCloseAdd = vi.fn();
    render(<Page adding onCloseAdd={onCloseAdd} />);
    const dialog = screen.getByRole("dialog", { name: "Add a group" });
    const input = within(dialog).getByLabelText("New group name") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "crew" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Add group/ }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("That group is already listed.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(input.value).toBe("crew");
    expect(onCloseAdd).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: /Add group/ }));
    await waitFor(() => expect(onCloseAdd).toHaveBeenCalled());
    expect(addGroup).toHaveBeenLastCalledWith("crew");
  });

  it("asks before removing, and offers no removal for built-in groups", async () => {
    render(<Page />);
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
    render(<Page />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeTruthy();
    expect(screen.queryByText(/Couldn’t load/)).toBeNull();
  });
});

describe("AdminPermissions phone", () => {
  it("picks a group first, then lists the sections for it", async () => {
    render(<Page isMobile />);
    await screen.findByRole("radiogroup", { name: "Group" });
    expect(screen.queryByRole("table")).toBeNull();
    expect(radio("Library for Friends", "Read").checked).toBe(true);
    fireEvent.click(radio("Group", "media-helpers"));
    expect(screen.queryByRole("radiogroup", { name: "Library for Friends" })).toBeNull();
    fireEvent.click(radio("System for media-helpers", "Read"));
    expect(setSectionLevel).toHaveBeenCalledWith("media-helpers", "system", "read");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("starts with the apps, and has no choice for admins", async () => {
    render(<Page isMobile />);
    const picker = await screen.findByRole("radiogroup", { name: "Group" });
    expect(within(picker).getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["friends", "media-helpers"]);
    const items = screen.getAllByRole("listitem");
    expect(items[0].textContent).toContain("AppsPlex, Overseerr");
    expect(items[0].textContent).toContain("Radarr or Sonarr");
    fireEvent.click(radio("Group", "media-helpers"));
    expect(screen.getAllByRole("listitem")[0].textContent).toContain("AppsPlex, Sonarr, Overseerr");
    await choose("media-helpers");
    fireEvent.click(appSwitch(/^Plex/));
    expect(setVisibility).toHaveBeenCalledWith("plex", "media-helpers", false);
  });
});

describe("AdminPermissions apps", () => {
  it("shows each group the apps its rules and the categories give it, without turned-off ones", async () => {
    render(<Page />);
    await screen.findByRole("table");
    expect(appsOf("Friends")).toEqual(["Plex", "Overseerr"]);
    expect(appsOf("media-helpers")).toEqual(["Plex", "Sonarr", "Overseerr"]);
    expect(screen.getByText(/don’t give Radarr or Sonarr/)).toBeTruthy();
  });

  it("lists every service with its switch, marking turned-off ones", async () => {
    render(<Page />);
    await choose("Friends");
    const dialog = screen.getByRole("dialog", { name: "Apps for Friends" });
    expect(within(dialog).getAllByRole("switch")).toHaveLength(4);
    expect([isOn(/^Plex/), isOn(/^Sonarr/), isOn(/^Jellyfin/)]).toEqual([true, false, true]);
    expect(appSwitch(/^Jellyfin/).textContent).toContain("Turned off");
    expect(appSwitch(/^Plex/).textContent).not.toContain("Turned off");
  });

  it("saves the service and group at once, and keeps the answer in the snapshot", async () => {
    let finish: () => void = () => {};
    vi.mocked(setVisibility).mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    render(<Page />);
    await choose("Friends");
    fireEvent.click(appSwitch(/^Sonarr/));
    expect(setVisibility).toHaveBeenCalledWith("sonarr", "friends", true);
    expect(isOn(/^Sonarr/)).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(snap.visibility).toContainEqual({ serviceId: "sonarr", groupName: "friends", visible: true });
    expect(isOn(/^Sonarr/)).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(appsOf("Friends")).toEqual(["Plex", "Sonarr", "Overseerr"]);
  });

  it("puts a switch back and says so when the save fails", async () => {
    vi.mocked(setVisibility).mockRejectedValue(new Error("x"));
    render(<Page />);
    await choose("Friends");
    fireEvent.click(appSwitch(/^Plex/));
    const dialog = screen.getByRole("dialog");
    expect((await within(dialog).findByRole("alert")).textContent).toContain("The change couldn't be saved. Try again.");
    expect(isOn(/^Plex/)).toBe(true);
    expect(snap.visibility).toHaveLength(1);
    fireEvent.click(within(dialog).getByTitle("Close (esc)"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("ignores an earlier save that ends after the later one", async () => {
    const settle: { ok: () => void; fail: () => void }[] = [];
    vi.mocked(setVisibility).mockImplementation(() => new Promise<void>((ok, reject) => settle.push({ ok, fail: () => reject(new Error("x")) })));
    render(<Page />);
    await choose("Friends");
    for (const _ of [1, 2, 3, 4]) fireEvent.click(appSwitch(/^Plex/));
    await act(async () => settle[3].ok());
    await act(async () => settle[0].ok());
    await act(async () => settle[1].fail());
    expect(isOn(/^Plex/)).toBe(true);
    expect(snap.visibility).toContainEqual({ serviceId: "plex", groupName: "friends", visible: true });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("lets the last tap on a switch decide while an earlier save is still running", async () => {
    const finish: (() => void)[] = [];
    vi.mocked(setVisibility).mockImplementation(() => new Promise<void>((resolve) => finish.push(resolve)));
    render(<Page />);
    await choose("Friends");
    fireEvent.click(appSwitch(/^Plex/));
    fireEvent.click(appSwitch(/^Plex/));
    expect(isOn(/^Plex/)).toBe(true);
    await act(async () => finish[0]());
    expect(isOn(/^Plex/)).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => finish[1]());
    expect(isOn(/^Plex/)).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("PermissionsView", () => {
  it.each([["a desktop", false], ["a phone", true]])("offers the preview and a new group on %s", async (_, isPhone) => {
    phone.is = isPhone;
    render(<PermissionsView />);
    await screen.findByText("People in none of these groups", { exact: false });
    expect(screen.getByText(/Admins can do everything/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Add a group/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Add a group" })).getByTitle("Close (esc)"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByRole("button", { name: /See Aerie as a member/ })).toHaveLength(1);
  });

  it("starts the preview on the way to Discover", async () => {
    render(<PermissionsView />);
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: /See Aerie as a member/ }));
    expect(push).toHaveBeenCalledWith("/");
    expect(portal.toggleRole).toHaveBeenCalledTimes(1);
  });
});
