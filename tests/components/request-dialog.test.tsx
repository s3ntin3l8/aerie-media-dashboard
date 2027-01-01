import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { RequestOptions, SeasonOption } from "@/lib/requests/dialog";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
const actions = vi.hoisted(() => ({ getRequestOptions: vi.fn(), getQualityProfiles: vi.fn(), submitRequest: vi.fn(), editRequest: vi.fn() }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels, setModalOpen: vi.fn() }) }));
vi.mock("@/app/(portal)/requests/actions", () => actions);

import { RequestDialog, type RequestTarget } from "@/components/requests/RequestDialog";

const seasons = (n: number): SeasonOption[] => Array.from({ length: n }, (_, i) => ({ number: i + 1, episodes: 10 }));
const ready = (over: Partial<Extract<RequestOptions, { status: "ready" }>> = {}): RequestOptions => ({
  status: "ready", kind: "series", tmdbId: 9, title: "The Paper Harbour", year: 2011, seasons: seasons(3), quota: null, own: [], ...over,
});
const SERIES: RequestTarget = { tmdbId: 9, kind: "series", title: "The Paper Harbour", art: "/a.jpg" };
const MOVIE: RequestTarget = { tmdbId: 7, kind: "movie", title: "Glasswing", year: 2022 };

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, requests: "write" };
  actions.getRequestOptions.mockReset().mockResolvedValue(ready());
  actions.getQualityProfiles.mockReset().mockResolvedValue([{ id: "default", label: "Default" }, { id: "4", label: "Ultra-HD" }]);
  actions.submitRequest.mockReset().mockResolvedValue({ ok: true, message: "", autoApproved: false });
  actions.editRequest.mockReset().mockResolvedValue({ ok: true, message: "Request updated" });
});

async function open(target: RequestTarget = SERIES, onSent = vi.fn(), onClose = vi.fn()) {
  render(<RequestDialog target={target} onSent={onSent} onClose={onClose} />);
  await act(async () => {});
  return { onSent, onClose };
}
const box = (n: number) => screen.getByRole("checkbox", { name: new RegExp(`^Season ${n} `) });
const main = (name: RegExp) => screen.getByRole("button", { name });
const checked = () => screen.getAllByRole("checkbox").filter((b) => (b as HTMLInputElement).checked).length;

describe("RequestDialog", () => {
  it("shows the poster, title, year and seasons, and no quality for a friend", async () => {
    await open();
    expect(screen.getByRole("dialog").querySelector("img")).toHaveAttribute("src", "/a.jpg");
    expect(screen.getByRole("heading", { name: "The Paper Harbour" })).toBeInTheDocument();
    expect(screen.getByText("Series, 2011, 3 seasons")).toBeInTheDocument();
    expect(checked()).toBe(3);
    expect(main(/^Ask for 3 seasons$/)).toBeEnabled();
    expect(screen.queryByText("More options")).toBeNull();
    expect(screen.queryByText(/used/)).toBeNull();
    expect(actions.getQualityProfiles).not.toHaveBeenCalled();
  });

  it("preselects only the first of more than three, and keeps the rest behind a button", async () => {
    actions.getRequestOptions.mockResolvedValue(ready({ seasons: seasons(11) }));
    await open();
    expect(checked()).toBe(1);
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Show 7 more seasons" }));
    expect(screen.getAllByRole("checkbox")).toHaveLength(11);
  });

  it("says why a season can't be chosen, and lists Specials last", async () => {
    actions.getRequestOptions.mockResolvedValue(ready({ seasons: [{ number: 1, episodes: 8, blocked: "here" }, { number: 2, episodes: 8, blocked: "requested" }, { number: 3, episodes: 1 }, { number: 0, episodes: 2 }] }));
    await open();
    expect(screen.getByRole("checkbox", { name: "Season 1 Already here" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Season 2 Already asked for" })).toBeDisabled();
    expect(screen.getAllByRole("checkbox").at(-1)).toHaveAccessibleName("Specials 2 episodes");
    expect(screen.getByRole("checkbox", { name: "Season 3 1 episode" })).toBeChecked();
    expect(checked()).toBe(1);
  });

  it("counts the selection against the limit", async () => {
    actions.getRequestOptions.mockResolvedValue(ready({ seasons: seasons(4), quota: { limit: 10, used: 9, left: 1, days: 7 } }));
    await open();
    expect(screen.getByText(/9 of 10 seasons used this week\./)).toBeInTheDocument();
    expect(main(/^Ask for season 1$/)).toBeEnabled();
    fireEvent.click(box(2));
    expect(main(/^Ask for 2 seasons$/)).toBeDisabled();
    expect(main(/^Ask for 2 seasons$/)).toHaveAccessibleDescription("You have 1 season left this week. Choose fewer seasons.");
    fireEvent.click(box(2));
    fireEvent.click(box(1));
    expect(main(/^Choose a season$/)).toBeDisabled();
  });

  it("explains a missing account and offers no button to ask", async () => {
    actions.getRequestOptions.mockResolvedValue({ status: "no-account" });
    await open();
    expect(screen.getByText(/isn’t linked to a request account/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ask|Try again/ })).toBeNull();
  });

  it("says a failed check and tries again", async () => {
    actions.getRequestOptions.mockResolvedValueOnce({ status: "failed", message: "That couldn’t be checked right now." });
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent("couldn’t be checked");
    await act(async () => fireEvent.click(main(/Try again/)));
    expect(checked()).toBe(3);
  });

  it.each([
    [false, "Waiting for an OK"],
    [true, "On its way"],
  ])("says what happened (approved: %s)", async (autoApproved, text) => {
    actions.submitRequest.mockResolvedValue({ ok: true, message: "", autoApproved });
    const { onSent, onClose } = await open();
    fireEvent.click(box(2));
    await act(async () => fireEvent.click(main(/^Ask for 2 seasons$/)));
    expect(actions.submitRequest).toHaveBeenCalledWith({ id: "9", kind: "series" }, [1, 3], undefined);
    expect(screen.getByRole("status")).toHaveTextContent(text);
    expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("sends once however often it is tapped", async () => {
    let resolve!: (v: unknown) => void;
    actions.submitRequest.mockReturnValue(new Promise((r) => (resolve = r)));
    await open();
    const button = main(/^Ask for 3 seasons$/);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toBeEnabled();
    expect(button).toHaveTextContent("Ask for 3 seasons");
    await act(async () => resolve({ ok: true, message: "" }));
    expect(actions.submitRequest).toHaveBeenCalledTimes(1);
  });

  it("shows why a request was refused and lets it be sent again", async () => {
    actions.submitRequest.mockResolvedValueOnce({ ok: false, message: "Season 1 is already here." });
    await open();
    await act(async () => fireEvent.click(main(/^Ask for 3 seasons$/)));
    expect(screen.getByRole("alert")).toHaveTextContent("Season 1 is already here.");
    actions.submitRequest.mockRejectedValueOnce(new Error("offline"));
    await act(async () => fireEvent.click(main(/^Ask for 3 seasons$/)));
    expect(screen.getByRole("alert")).toHaveTextContent("couldn’t be sent");
    await act(async () => fireEvent.click(main(/^Ask for 3 seasons$/)));
    expect(actions.submitRequest).toHaveBeenCalledTimes(3);
  });

  it("offers a movie one button, or says why it can't be asked for", async () => {
    actions.getRequestOptions.mockResolvedValue(ready({ kind: "movie", tmdbId: 7, title: "Glasswing", year: 2022, seasons: [], quota: { limit: 5, used: 1, left: 4, days: 7 } }));
    await open(MOVIE);
    expect(screen.getByText("Movie, 2022")).toBeInTheDocument();
    expect(screen.getByText(/1 of 5 movies used this week\./)).toBeInTheDocument();
    await act(async () => fireEvent.click(main(/^Ask for this movie$/)));
    expect(actions.submitRequest).toHaveBeenCalledWith({ id: "7", kind: "movie" }, [], undefined);
  });

  it("has no button for a movie already here", async () => {
    actions.getRequestOptions.mockResolvedValue(ready({ kind: "movie", seasons: [], blocked: "here" }));
    await open(MOVIE);
    expect(screen.getByText("Already here.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ask/ })).toBeNull();
  });

  it("lets someone with `library` write choose a profile under More options", async () => {
    viewer.levels = { ...NO_LEVELS, requests: "write", library: "write" };
    await open();
    expect(screen.getByText("More options")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Quality"), { target: { value: "4" } });
    await act(async () => fireEvent.click(main(/^Ask for 3 seasons$/)));
    expect(actions.submitRequest).toHaveBeenCalledWith({ id: "9", kind: "series" }, [1, 2, 3], "4");
  });

  it("changes a request's seasons", async () => {
    actions.getRequestOptions.mockResolvedValue(ready({ own: [2] }));
    await open({ ...SERIES, requestId: "os-4" });
    expect(actions.getRequestOptions).toHaveBeenCalledWith({ requestId: "os-4" });
    expect(checked()).toBe(1);
    fireEvent.click(box(3));
    await act(async () => fireEvent.click(main(/^Save changes$/)));
    expect(actions.editRequest).toHaveBeenCalledWith("os-4", [2, 3], undefined);
    expect(screen.getByRole("status")).toHaveTextContent("Request updated");
  });

  it("changes a movie's quality only once one is chosen", async () => {
    viewer.levels = { ...NO_LEVELS, requests: "write", library: "write" };
    actions.getRequestOptions.mockResolvedValue(ready({ kind: "movie", seasons: [], quota: { limit: 1, used: 1, left: 0, days: 7 } }));
    await open({ ...MOVIE, requestId: "os-5" });
    expect(main(/^Save changes$/)).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Quality"), { target: { value: "4" } });
    await act(async () => fireEvent.click(main(/^Save changes$/)));
    expect(actions.editRequest).toHaveBeenCalledWith("os-5", [], "4");
  });

  it("says so when a movie change can't read the quality choices", async () => {
    viewer.levels = { ...NO_LEVELS, requests: "write", library: "write" };
    actions.getQualityProfiles.mockRejectedValue(new Error("x"));
    actions.getRequestOptions.mockResolvedValue(ready({ kind: "movie", seasons: [] }));
    await open({ ...MOVIE, requestId: "os-5" });
    expect(screen.getByRole("alert")).toHaveTextContent("quality choices couldn’t be read");
  });

  it("has nothing to change for a friend's movie", async () => {
    actions.getRequestOptions.mockResolvedValue(ready({ kind: "movie", seasons: [] }));
    await open({ ...MOVIE, requestId: "os-5" });
    expect(screen.getByText("There is nothing to change for a movie.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save/ })).toBeNull();
  });
});

describe("while the request is sent", () => {
  it("keeps the focus and the label, and can be tried again after a refusal", async () => {
    let resolve!: (v: unknown) => void;
    actions.submitRequest.mockReturnValue(new Promise((r) => (resolve = r)));
    const { onClose } = await open();
    const button = main(/^Ask for 3 seasons$/);
    button.focus();
    fireEvent.click(button);
    expect(button).toHaveFocus();
    expect(screen.getByText("Sending")).toBeInTheDocument();
    // Closing follows the dialog's own rules.
    fireEvent.click(screen.getByTitle("Close (esc)"));
    expect(onClose).toHaveBeenCalledOnce();
    await act(async () => resolve({ ok: false, message: "No room." }));
    expect(screen.getByRole("alert")).toHaveTextContent("No room.");
    expect(button).toHaveFocus();
    expect(button).not.toHaveAttribute("aria-busy");
    fireEvent.click(button);
    expect(actions.submitRequest).toHaveBeenCalledTimes(2);
  });
});
