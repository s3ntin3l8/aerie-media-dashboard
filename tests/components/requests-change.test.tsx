import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import type { MediaRequest } from "@/lib/types";
import { levelsFor } from "../levels";

const push = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const pending: MediaRequest = { id: "os-4", title: "Dune", kind: "series", year: 2021, user: "u1", status: "pending", requested: "1 Jan", portalUser: "u1" };
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/requests" }));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => ({ requests: [pending], users: [{ id: "u1", name: "Me", linked: true }], issues: null, requestCounts: null, services: [] }),
  useRefresh: () => refresh,
  usePatchData: () => vi.fn(),
}));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ role: "user", levels: levelsFor("user"), user: { id: "u1" }, setModalOpen: vi.fn() }),
}));
vi.mock("@/components/hooks/useRequestReview", () => ({
  useRequestReview: () => ({ acted: {}, onAct: vi.fn(), applyActed: (l: unknown) => l }),
}));
vi.mock("@/app/(portal)/admin/actions", () => ({ reviewRequest: vi.fn(), setQueueSource: vi.fn() }));
vi.mock("@/app/(portal)/requests/actions", () => ({ deleteRequest: vi.fn(), getMediaDetail: vi.fn(async () => ({})) }));
// The dialog has its own tests.
vi.mock("@/components/requests/RequestDialog", () => ({
  changeTarget: (r: MediaRequest) => ({ requestId: r.id }),
  RequestDialog: ({ target, onSent, onClose }: { target: { requestId: string }; onSent: (r: { ok: boolean }) => void; onClose: () => void }) => (
    <div data-testid="change">
      {target.requestId}
      <button onClick={() => onSent({ ok: false })}>refused</button>
      <button onClick={() => onSent({ ok: true })}>saved</button>
      <button onClick={onClose}>shut</button>
    </div>
  ),
}));

import { Requests } from "@/components/views/Requests";
import { MobileRequests } from "@/components/mobile/screens/MobileRequests";

beforeEach(() => vi.clearAllMocks());

function checkChange() {
  expect(screen.getByTestId("change")).toHaveTextContent("os-4");
  fireEvent.click(screen.getByText("refused"));
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("saved"));
  expect(refresh).toHaveBeenCalled();
  fireEvent.click(screen.getByText("shut"));
  expect(screen.queryByTestId("change")).toBeNull();
}

describe("changing a request", () => {
  it("opens the request dialog from a card on a desktop", () => {
    render(<Requests />);
    fireEvent.click(screen.getByTitle("Edit seasons/quality"));
    checkChange();
  });

  it("opens it from the details on a phone", () => {
    render(<MobileRequests />);
    fireEvent.click(screen.getByText("Dune"));
    fireEvent.click(screen.getByRole("button", { name: /Edit/ }));
    checkChange();
  });
});

describe("asking for something new", () => {
  it.each([
    ["desktop", () => <Requests />, () => screen.getByText("Search movies & shows to request…")],
    ["phone", () => <MobileRequests />, () => screen.getByRole("button", { name: "Request new media" })],
  ])("leads to the search on the start page (%s)", (_n, view, entry) => {
    render(view());
    fireEvent.click(entry());
    expect(push).toHaveBeenCalledWith("/");
  });
});
