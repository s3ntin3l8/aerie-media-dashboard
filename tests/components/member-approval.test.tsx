import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import React from "react";

const read = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());
const saveQuota = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const setModalOpen = vi.hoisted(() => vi.fn());
const mobile = vi.hoisted(() => ({ value: false }));

vi.mock("@/app/(portal)/admin/actions", () => ({ getApprovalChoices: read, setAutoApprove: save, setUserOverseerrQuota: saveQuota }));
vi.mock("@/app/(portal)/admin/account-actions", () => ({ setWatchAccounts: vi.fn() }));
const readAt = vi.hoisted(() => ({ value: 0 }));
vi.mock("@/components/portal/DataProvider", () => {
  const useData = vi.fn();
  return { useData, useSnapshot: (pick: (s: unknown) => unknown) => pick(useData()), useSnapshotTime: () => readAt.value, useRefresh: () => refresh };
});
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ user: { id: "boss" }, setModalOpen }) }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => mobile.value }));
vi.mock("@/components/views/admin/AdminFrame", () => ({ AdminFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/views/admin/AdminParts", () => ({ AdminParts: () => null }));

import { useData } from "@/components/portal/DataProvider";
import { AdminMembers } from "@/components/views/admin/AdminMembers";
import { PeopleView } from "@/components/views/admin/PeopleView";
import { limitLines } from "@/components/views/admin/MemberLimits";

const quota = (limit: number | null, days = 7, used = 0) => ({ limit, days, used, remaining: 0, restricted: false });
const member = (id: string, name: string, over: object = {}) => ({
  id, name, email: `${id}@x.test`, role: "user", groups: ["friends"], linked: true, movieQuota: quota(5, 7, 2), tvQuota: quota(10, 7, 3), ...over,
});
const USERS = [
  member("boss", "Boss", { role: "admin", groups: ["admins"] }),
  member("bo", "Bo", { linked: false, movieQuota: null, tvQuota: null }),
  member("ada", "Ada"),
  member("cy", "Cy", { movieQuota: quota(null), tvQuota: quota(null) }),
  member("di", "Di", { movieQuota: null, tvQuota: null }),
];
const PEOPLE = {
  boss: { status: "always", reason: "owner" },
  ada: { status: "choice", movies: true, series: false },
  bo: { status: "unlinked" },
  cy: { status: "always", reason: "manager" },
  di: { status: "unreadable" },
};
const snapshot = (users: object[]) => vi.mocked(useData).mockReturnValue({ users, groups: [{ name: "friends", label: "Friends" }, { name: "admins", label: "Admins" }] } as never);

beforeEach(() => {
  vi.clearAllMocks();
  mobile.value = false;
  snapshot(USERS);
  read.mockResolvedValue({ ok: true, people: PEOPLE });
  // No media server: the accounts have tests of their own (member-watches.test.tsx).
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ servers: {}, people: {} }))));
  saveQuota.mockResolvedValue(undefined);
});

const radios = (name: string) => screen.getByRole("radiogroup", { name });
const option = (name: string, text: string) => within(radios(name)).getByRole("radio", { name: text });
const row = (name: string) => screen.getByText(name, { selector: "strong" }).closest("tr") as HTMLElement;
const field = (name: string) => screen.getByRole("spinbutton", { name });
const type = (name: string, value: string) => {
  fireEvent.change(field(name), { target: { value } });
  fireEvent.blur(field(name));
};
const loaded = () => screen.findByRole("radiogroup", { name: "Movies for Ada" });
/** The desktop's Change dialog for Ada. */
async function change() {
  const view = render(<AdminMembers isMobile={false} />);
  await loaded();
  fireEvent.click(screen.getByRole("button", { name: "Change the limit for Ada" }));
  return view;
}

describe("limitLines", () => {
  const lines = (movies: number | null, movieDays: number, seasons: number | null, tvDays: number) =>
    limitLines({ movieQuotaLimit: movies, movieQuotaDays: movieDays, tvQuotaLimit: seasons, tvQuotaDays: tvDays });

  it("writes one period once and two periods out", () => {
    expect(lines(5, 7, 10, 7)).toEqual(["5 movies, 10 seasons", "every 7 days"]);
    expect(lines(1, 1, 10, 30)).toEqual(["1 movie every day", "10 seasons every 30 days"]);
  });

  it("says which kind has no limit", () => {
    expect(lines(null, 7, null, 7)).toEqual(["No limit"]);
    expect(lines(5, 7, null, 7)).toEqual(["5 movies every 7 days", "No limit on seasons"]);
    expect(lines(null, 7, 1, 7)).toEqual(["1 season every 7 days", "No limit on movies"]);
  });
});

describe("People — desktop", () => {
  it("shows each kind of row", async () => {
    render(<AdminMembers isMobile={false} />);
    await loaded();
    expect(option("Movies for Ada", "Automatic")).toBeChecked();
    expect(option("Series for Ada", "Needs an OK")).toBeChecked();
    expect(screen.getAllByRole("radiogroup")).toHaveLength(2);
    expect(row("Ada")).toHaveTextContent("Friends");
    expect(row("Ada")).toHaveTextContent("5 movies, 10 seasonsevery 7 days");
    expect(row("Bo")).toHaveTextContent("No Overseerr accountCan look, but not ask for anything––");
    expect(row("Boss")).toHaveTextContent("Admins, youAlways approvedAlways approvedNo limit");
    expect(within(row("Boss")).queryByRole("button")).toBeNull();
    // Overseerr does hold a limit against someone who only manages requests.
    expect(within(row("Cy")).getByRole("button", { name: "Change the limit for Cy" })).toBeInTheDocument();
    expect(row("Di")).toHaveTextContent("couldn't be read");
    expect(row("Di")).toHaveTextContent("Not available");
    expect(screen.getAllByRole("row").slice(1).map((r) => r.querySelector("strong")!.textContent)).toEqual(["Ada", "Cy", "Di", "Bo", "Boss"]);
    expect(screen.getByRole("link", { name: "group" })).toHaveAttribute("href", "/admin/permissions");
  });

  it("says when choices are loading or someone is new", async () => {
    read.mockReturnValueOnce(new Promise(() => {}));
    const first = render(<AdminMembers isMobile={false} />);
    // Said once; each person's place holds a shape.
    expect(await screen.findByText("Loading the approval choices…")).toHaveAttribute("role", "status");
    expect(first.container.querySelectorAll("tbody .aerie-skeleton")).toHaveLength(USERS.length);
    first.unmount();
    snapshot([member("new", "New")]);
    render(<AdminMembers isMobile={false} />);
    expect(await screen.findByText("Reload to see their choices.")).toBeInTheDocument();
  });

  it("says why nothing can be chosen and offers another try", async () => {
    read.mockResolvedValueOnce({ ok: false, error: "Overseerr isn't set up, so there is nothing to choose yet." });
    render(<AdminMembers isMobile={false} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("isn't set up");
    expect(row("Ada")).toHaveTextContent("Not available right now.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await loaded()).toBeInTheDocument();
  });

  it("shows a choice as changed at once and keeps what Overseerr holds afterwards", async () => {
    let answer!: (v: unknown) => void;
    save.mockReturnValue(new Promise((r) => (answer = r)));
    render(<AdminMembers isMobile={false} />);
    await loaded();
    fireEvent.click(option("Series for Ada", "Automatic"));
    expect(save).toHaveBeenCalledWith({ userId: "ada", kind: "series", on: true });
    expect(option("Series for Ada", "Automatic")).toBeChecked();
    await act(async () => answer({ ok: true, state: { status: "choice", movies: true, series: true } }));
    expect(option("Series for Ada", "Automatic")).toBeChecked();
    expect(read).toHaveBeenCalledOnce();
  });

  it.each([
    ["refuses", () => save.mockResolvedValue({ ok: false, error: "Overseerr didn't accept the change." }), "didn't accept the change"],
    ["throws", () => save.mockRejectedValue(new Error("offline")), "couldn't be saved"],
  ])("puts a choice back and says so when saving %s", async (_how, arrange, message) => {
    arrange();
    render(<AdminMembers isMobile={false} />);
    await loaded();
    // Nothing can be read afterwards either: the old value stays.
    read.mockResolvedValue({ ok: false, error: "gone" });
    fireEvent.click(option("Movies for Ada", "Needs an OK"));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(option("Movies for Ada", "Automatic")).toBeChecked();
  });
});

describe("People — changing a limit", () => {
  it("shows the fields with what is used and saves a field when it is left", async () => {
    await change();
    const dialog = screen.getByRole("dialog", { name: "Ada" });
    expect(within(dialog).queryByRole("radiogroup")).toBeNull();
    expect(dialog).toHaveTextContent("Movies: 2 of 5 used now. Seasons: 3 of 10 used now.");
    type("Days for seasons", "30");
    // Shown at once, in the fields and in the table.
    expect(row("Ada")).toHaveTextContent("5 movies every 7 days10 seasons every 30 days");
    await waitFor(() => expect(saveQuota).toHaveBeenCalledWith("ada", { movieQuotaLimit: 5, movieQuotaDays: 7, tvQuotaLimit: 10, tvQuotaDays: 30 }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("does not save a field that was left as it was", async () => {
    await change();
    fireEvent.blur(field("Movies allowed"));
    type("Movies allowed", "5");
    expect(saveQuota).not.toHaveBeenCalled();
  });

  it("takes an empty number as no limit and saves on Enter", async () => {
    await change();
    fireEvent.change(field("Seasons allowed"), { target: { value: "" } });
    fireEvent.keyDown(field("Seasons allowed"), { key: "Enter" });
    await waitFor(() => expect(saveQuota).toHaveBeenCalledWith("ada", expect.objectContaining({ tvQuotaLimit: null, movieQuotaLimit: 5 })));
    expect(row("Ada")).toHaveTextContent("No limit on seasons");
  });

  it("switches the limit off and on again", async () => {
    await change();
    fireEvent.click(screen.getByRole("button", { name: "Limit requests" }));
    expect(row("Ada")).toHaveTextContent("No limit");
    expect(screen.queryByRole("spinbutton")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limit requests" }));
    await waitFor(() => expect(saveQuota).toHaveBeenLastCalledWith("ada", { movieQuotaLimit: 10, movieQuotaDays: 7, tvQuotaLimit: 10, tvQuotaDays: 7 }));
  });

  it("saves what was typed when the dialog is closed with the field still open", async () => {
    await change();
    fireEvent.change(field("Movies allowed"), { target: { value: "8" } });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(saveQuota).toHaveBeenCalledWith("ada", expect.objectContaining({ movieQuotaLimit: 8 })));
  });

  it("puts the old value back and says so when saving fails", async () => {
    saveQuota.mockRejectedValue(new Error("offline"));
    await change();
    type("Movies allowed", "8");
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't be saved");
    expect(field("Movies allowed")).toHaveValue(5);
    expect(row("Ada")).toHaveTextContent("5 movies, 10 seasons");
    // With the dialog shut, the row says it.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(within(row("Ada")).getByRole("alert")).toBeInTheDocument();
  });

  it("goes back to the last value Overseerr took, then follows a newer read", async () => {
    saveQuota.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("offline"));
    const view = await change();
    type("Movies allowed", "8");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    type("Movies allowed", "9");
    await screen.findByRole("alert");
    expect(field("Movies allowed")).toHaveValue(8);
    snapshot(USERS.map((u) => (u.id === "ada" ? { ...u, movieQuota: quota(3) } : u)));
    view.rerender(<AdminMembers isMobile={false} />);
    expect(field("Movies allowed")).toHaveValue(3);
  });

  it("follows what was read while it saved, although the next read is the same list", async () => {
    let saved = () => {};
    saveQuota.mockReturnValueOnce(new Promise<void>((done) => { saved = done; }));
    const view = await change();
    type("Movies allowed", "8");
    // Overseerr made 7 of it, and a poll says so before the save is through.
    snapshot(USERS.map((u) => (u.id === "ada" ? { ...u, movieQuota: quota(7) } : u)));
    view.rerender(<AdminMembers isMobile={false} />);
    expect(field("Movies allowed")).toHaveValue(8);
    saved();
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    readAt.value += 1;
    view.rerender(<AdminMembers isMobile={false} />);
    expect(field("Movies allowed")).toHaveValue(7);
  });
});

describe("People — phone", () => {
  it("names each row by the person and the summary alone", async () => {
    render(<AdminMembers isMobile />);
    expect(await screen.findByRole("button", { name: /^Ada\s*Movies automatic, series need an OK$/ })).toBeInTheDocument();
  });

  it("lists everyone with a short summary", async () => {
    render(<AdminMembers isMobile />);
    await screen.findByText("Movies automatic, series need an OK");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent!.replace("chevron_right", ""))).toEqual([
      expect.stringContaining("AdaMovies automatic, series need an OK"),
      expect.stringContaining("CyAlways approved"),
      expect.stringContaining("DiTheir account couldn't be read"),
      expect.stringContaining("BoNo Overseerr account"),
      expect.stringContaining("BossAlways approved"),
    ]);
  });

  it.each([
    [true, true, "Movies and series automatic"],
    [false, true, "Series automatic, movies need an OK"],
    [false, false, "Everything needs an OK"],
  ])("sums up movies %s and series %s", async (movies, series, summary) => {
    read.mockResolvedValue({ ok: true, people: { ada: { status: "choice", movies, series } } });
    snapshot([member("ada", "Ada")]);
    render(<AdminMembers isMobile />);
    expect(await screen.findByText(summary)).toBeInTheDocument();
  });

  const open = async (name: string) => {
    render(<AdminMembers isMobile />);
    await screen.findByText("Movies automatic, series need an OK");
    fireEvent.click(screen.getByText(name, { selector: "strong" }).closest("button")!);
    return screen.getByRole("dialog", { name });
  };

  it("opens a sheet with the same choices and limit", async () => {
    save.mockResolvedValue({ ok: false, error: "Overseerr didn't accept the change." });
    const sheet = await open("Ada");
    expect(within(sheet).getByRole("radiogroup", { name: "Series for Ada" })).toBeInTheDocument();
    expect(within(sheet).getByRole("spinbutton", { name: "Movies allowed" })).toHaveValue(5);
    fireEvent.click(option("Series for Ada", "Automatic"));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("didn't accept");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    fireEvent.click(within(sheet).getByTitle("Close (esc)"));
    expect(screen.getByRole("alert")).toHaveTextContent("didn't accept");
  });

  it("offers no limit to someone without an account", async () => {
    const sheet = await open("Bo");
    expect(sheet).toHaveTextContent("Can look, but not ask for anything");
    expect(within(sheet).queryByRole("button", { name: "Limit requests" })).toBeNull();
  });

  it("offers no limit to an administrator", async () => {
    const sheet = await open("Boss");
    expect(sheet).toHaveTextContent("Always approved");
    expect(sheet).toHaveTextContent("No limit applies to them.");
  });

  it("says when a limit couldn't be read", async () => {
    const sheet = await open("Di");
    expect(sheet).toHaveTextContent("Their limit couldn't be read.");
  });
});

describe("PeopleView", () => {
  it("asks whose requests need an OK and links to them on a desktop", () => {
    render(<PeopleView />);
    expect(screen.getByRole("heading", { name: "Whose requests need an OK?" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Requests" })).toHaveAttribute("href", "/requests");
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("keeps the heading short on a phone", () => {
    mobile.value = true;
    render(<PeopleView />);
    expect(screen.queryByRole("link", { name: "Requests" })).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
