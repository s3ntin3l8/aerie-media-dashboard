import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import React from "react";

const read = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());

vi.mock("@/app/(portal)/admin/actions", () => ({ getApprovalChoices: read, setAutoApprove: save, setUserOverseerrQuota: vi.fn() }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: vi.fn(), useRefresh: () => vi.fn() }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ user: { id: "boss" } }) }));

import { useData } from "@/components/portal/DataProvider";
import { AdminMembers } from "@/components/views/admin/AdminMembers";

const member = (id: string, name: string) => ({ id, name, email: `${id}@x.test`, role: "user", groups: ["friends"], linked: true, movieQuota: null, tvQuota: null });
const PEOPLE = {
  boss: { status: "always", reason: "owner" },
  ada: { status: "choice", movies: true, series: false },
  bo: { status: "unlinked" },
  cy: { status: "always", reason: "admin" },
  di: { status: "unreadable" },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useData).mockReturnValue({ users: [member("boss", "Boss"), member("ada", "Ada"), member("bo", "Bo"), member("cy", "Cy"), member("di", "Di")] } as never);
  read.mockResolvedValue({ ok: true, people: PEOPLE });
});

const group = (name: string) => screen.getByRole("radiogroup", { name });
const option = (name: string, text: string) => within(group(name)).getByRole("radio", { name: text });

describe.each([
  ["desktop", false],
  ["phone", true],
])("AdminMembers approval — %s", (_layout, isMobile) => {
  it("shows both choices for a linked person and an explanation for the others", async () => {
    render(<AdminMembers isMobile={isMobile} />);
    await screen.findByRole("radiogroup", { name: "Movies for Ada" });
    expect(option("Movies for Ada", "Approved automatically")).toBeChecked();
    expect(option("Series for Ada", "Needs an OK")).toBeChecked();
    expect(screen.getAllByRole("radiogroup")).toHaveLength(2);
    expect(screen.getByText("Always approved: they own Overseerr.")).toBeInTheDocument();
    expect(screen.getByText("Always approved: they are an administrator in Overseerr.")).toBeInTheDocument();
    expect(screen.getByText("No Overseerr account linked")).toBeInTheDocument();
    expect(screen.getByText(/account couldn't be read/)).toBeInTheDocument();
    expect(screen.getByText(/stored in Overseerr, so it applies there too/)).toBeInTheDocument();
    expect(screen.queryByRole("table") !== null).toBe(!isMobile);
  });

  it("saves a choice and shows what Overseerr holds afterwards", async () => {
    save.mockResolvedValue({ ok: true, state: { status: "choice", movies: true, series: true } });
    render(<AdminMembers isMobile={isMobile} />);
    await screen.findByRole("radiogroup", { name: "Series for Ada" });
    fireEvent.click(option("Series for Ada", "Approved automatically"));
    expect(save).toHaveBeenCalledWith({ userId: "ada", kind: "series", on: true });
    await waitFor(() => expect(option("Series for Ada", "Approved automatically")).toBeChecked());
    expect(read).toHaveBeenCalledOnce();
  });

  it("shows why a change failed and reads the choices again", async () => {
    save.mockResolvedValue({ ok: false, error: "Overseerr didn't accept the change." });
    render(<AdminMembers isMobile={isMobile} />);
    await screen.findByRole("radiogroup", { name: "Movies for Ada" });
    fireEvent.click(option("Movies for Ada", "Needs an OK"));
    expect(await screen.findByRole("alert")).toHaveTextContent("didn't accept the change");
    expect(option("Movies for Ada", "Approved automatically")).toBeChecked();
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe("AdminMembers newcomers", () => {
  it("asks for a reload for someone who appeared after the read", async () => {
    vi.mocked(useData).mockReturnValue({ users: [member("new", "New")] } as never);
    render(<AdminMembers isMobile />);
    expect(await screen.findByText("Reload to see their choices.")).toBeInTheDocument();
  });
});

describe("AdminMembers order", () => {
  it("lists admins after the people with something to choose", () => {
    vi.mocked(useData).mockReturnValue({ users: [{ ...member("boss", "Boss"), role: "admin" }, member("ada", "Ada")] } as never);
    render(<AdminMembers isMobile />);
    expect(screen.getAllByText(/@x\.test$/).map((n) => n.textContent)).toEqual(["ada@x.test", "boss@x.test"]);
  });
});

describe("AdminMembers approval — failures", () => {
  it("says why nothing can be chosen and offers another try", async () => {
    read.mockResolvedValueOnce({ ok: false, error: "Overseerr isn't set up, so there is nothing to choose yet." });
    render(<AdminMembers isMobile={false} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("isn't set up");
    expect(screen.queryByRole("radiogroup")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("radiogroup", { name: "Movies for Ada" })).toBeInTheDocument();
  });

  it("copes with a read or a write that throws", async () => {
    read.mockRejectedValueOnce(new Error("offline"));
    save.mockRejectedValue(new Error("offline"));
    render(<AdminMembers isMobile />);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByRole("radiogroup", { name: "Movies for Ada" });
    fireEvent.click(option("Movies for Ada", "Needs an OK"));
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't be saved");
  });
});
