import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/app/(portal)/admin/account-actions", () => ({ setWatchAccounts: save }));
vi.mock("@/app/(portal)/admin/actions", () => ({
  getApprovalChoices: vi.fn(async () => ({ ok: true, people: { cleo: { status: "choice", movies: false, series: false }, ada: { status: "unlinked" } } })),
  setAutoApprove: vi.fn(),
  setUserOverseerrQuota: vi.fn(),
}));
const snapshot = vi.hoisted(() => ({ value: {} as object }));
vi.mock("@/components/portal/DataProvider", () => ({ useSnapshot: (pick: (s: unknown) => unknown) => pick(snapshot.value), useSnapshotTime: () => 0, useRefresh: () => refresh }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ user: { id: "boss" }, role: "admin", realRole: "admin", setModalOpen: vi.fn() }) }));

import { AdminMembers } from "@/components/views/admin/AdminMembers";
import type { WatchAccounts } from "@/lib/admin/watchAccountTypes";

const quota = { limit: 5, days: 7, used: 0, remaining: 5, restricted: false };
const member = (id: string, name: string) => ({ id, name, email: `${id}@x.test`, role: "user", groups: [], linked: id === "cleo", movieQuota: quota, tvQuota: quota });
snapshot.value = { users: [member("cleo", "Cleo Hart"), member("ada", "Ada Lind")], groups: [] };

const nothing = { plex: null, jellyfin: null, plexByEmail: null };
let answer: WatchAccounts;
let status: number;

beforeEach(() => {
  vi.clearAllMocks();
  status = 200;
  answer = {
    servers: {
      plex: [{ id: "11", name: "cleo", disabled: false }, { id: "33", name: "den", disabled: false }],
      jellyfin: [{ id: "jf-1", name: "cleo", disabled: false }, { id: "jf-2", name: "attic", disabled: true }],
    },
    people: { cleo: { ...nothing, jellyfin: "jf-1", plexByEmail: "cleo" }, ada: nothing },
  };
  save.mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(answer), { status })));
});

const row = (name: string) => screen.getByText(name, { selector: "strong" }).closest("tr") as HTMLElement;
const select = (name: string) => screen.getByRole<HTMLSelectElement>("combobox", { name });
const options = (name: string) => [...select(name).options].map((o) => o.text);
const pick = async (name: string, value: string) => {
  await act(async () => {
    fireEvent.change(select(name), { target: { value } });
  });
};
async function desktop(button = "Change the accounts of Cleo Hart") {
  render(<AdminMembers isMobile={false} />);
  fireEvent.click(await screen.findByRole("button", { name: button }));
}

describe("the table", () => {
  it("says on which servers a person has an account", async () => {
    render(<AdminMembers isMobile={false} />);
    await screen.findByText("Plex, Jellyfin");
    expect(row("Cleo Hart")).toHaveTextContent("Plex, Jellyfin");
    expect(within(row("Ada Lind")).getByText("No account known")).toBeInTheDocument();
    expect(within(row("Ada Lind")).getByRole("button", { name: "Choose the accounts of Ada Lind" })).toBeInTheDocument();
  });

  it("doesn't claim there is no account when Plex's couldn't be read", async () => {
    answer.servers.plex = null;
    render(<AdminMembers isMobile={false} />);
    await waitFor(() => expect(row("Ada Lind")).toHaveTextContent("Not available"));
    expect(screen.queryByText("No account known")).toBeNull();
  });

  it("has no column when no media server is set up", async () => {
    answer.servers = {};
    render(<AdminMembers isMobile={false} />);
    await waitFor(() => expect(screen.queryByRole("columnheader", { name: "Watches on" })).toBeNull());
  });

  it("has no column, and no failure, for someone who may not read the accounts", async () => {
    status = 403;
    render(<AdminMembers isMobile={false} />);
    await waitFor(() => expect(screen.queryByRole("columnheader", { name: "Watches on" })).toBeNull());
    expect(screen.queryByText(/accounts people watch with/)).toBeNull();
  });

  it("offers to read again after a failure", async () => {
    status = 500;
    render(<AdminMembers isMobile={false} />);
    const alert = (await screen.findByText(/accounts people watch with couldn't be read/)).closest("p")!;
    status = 200;
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Plex, Jellyfin")).toBeInTheDocument();
    expect(screen.queryByText(/accounts people watch with/)).toBeNull();
  });
});

describe("the dialog", () => {
  it("shows a select per server, with the accounts' names", async () => {
    await desktop();
    expect(options("Plex account")).toEqual(["Found by email: cleo", "cleo", "den"]);
    expect(select("Plex account").value).toBe("");
    expect(options("Jellyfin account")).toEqual(["No account", "cleo", "attic (switched off)"]);
    expect(select("Jellyfin account").value).toBe("jf-1");
    // On a desktop the limit has its own button.
    expect(screen.queryByText("Limit requests")).toBeNull();
  });

  it("is the same dialog as the other settings on a phone", async () => {
    render(<AdminMembers isMobile />);
    fireEvent.click(screen.getByRole("button", { name: /^Cleo Hart/ }));
    expect(await screen.findByRole("combobox", { name: "Jellyfin account" })).toBeInTheDocument();
    expect(screen.getByText("Limit requests")).toBeInTheDocument();
  });

  it("says when nobody is found by email", async () => {
    await desktop("Choose the accounts of Ada Lind");
    expect(options("Plex account")[0]).toBe("Not found by email");
  });

  it("saves a choice and the way back to none", async () => {
    await desktop();
    answer.people.cleo = { ...answer.people.cleo, plex: "33" };
    await pick("Plex account", "33");
    expect(save).toHaveBeenLastCalledWith({ userId: "cleo", plex: "33" });
    expect(select("Plex account").value).toBe("33");
    expect(refresh).toHaveBeenCalled();
    answer.people.cleo = { ...answer.people.cleo, jellyfin: null };
    await pick("Jellyfin account", "");
    expect(save).toHaveBeenLastCalledWith({ userId: "cleo", jellyfin: null });
    expect(select("Jellyfin account").value).toBe("");
  });

  it("goes back to what it was when the account is someone else's, and says whose", async () => {
    save.mockResolvedValue({ ok: false, error: "This account already belongs to Milo Brandt." });
    await desktop();
    await pick("Plex account", "33");
    expect(screen.getByRole("alert")).toHaveTextContent("This account already belongs to Milo Brandt.");
    expect(select("Plex account").value).toBe("");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps the saved choice when reading again fails", async () => {
    await desktop();
    status = 500;
    await pick("Plex account", "33");
    expect(select("Plex account").value).toBe("33");
  });

  it("has a sentence instead of the select of a server that can't be read", async () => {
    answer.servers.jellyfin = null;
    await desktop();
    expect(screen.queryByRole("combobox", { name: "Jellyfin account" })).toBeNull();
    expect(screen.getByText(/Jellyfin's accounts couldn't be read/)).toHaveTextContent("What was chosen stays as it is.");
    expect(select("Plex account")).toBeInTheDocument();
  });

  it("still shows a chosen account the server no longer has", async () => {
    answer.people.cleo = { ...answer.people.cleo, jellyfin: "jf-gone" };
    await desktop();
    expect(select("Jellyfin account").selectedOptions[0].text).toBe("An account that no longer exists");
  });
});
