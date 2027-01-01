// Deciding from the dashboard panel: approving is one tap, declining asks for the reason first.
import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent, act, renderHook } from "@testing-library/react";
import { okRegion, render } from "../messages";
import React from "react";
import { levelsFor } from "../levels";

const reviewRequest = vi.hoisted(() => vi.fn(async () => ({ ok: true, message: "Request approved" })));
const request = { id: "os-1", title: "Dune", kind: "movie", year: 2021, user: "2", status: "pending", requested: "1d", requesterName: "Sam" };
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ role: "admin", levels: levelsFor("admin"), user: { id: "me" } }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ requests: [request], users: [] }), useRefresh: () => vi.fn() }));
vi.mock("@/app/(portal)/requests/actions", () => ({ reviewRequest, resolveDiscoverItem: vi.fn() }));
vi.mock("@/app/(portal)/actions", () => ({ setDashboardsAction: vi.fn() }));
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));

import { useDashboard } from "@/components/portal/useDashboard";

describe("the dashboard's approval panel", () => {
  it("approves at once and opens the reason dialog for a decline", async () => {
    const store = { admin: [{ uid: "mr-0", type: "myRequests", x: 0, y: 0, w: 4, h: 4 }], user: [], mobile: {} };
    const { result } = renderHook(() => useDashboard(store));
    const view = render(<>{result.current.renderWidget(result.current.layout[0])}</>);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Approve" })));
    expect(reviewRequest).toHaveBeenCalledWith("os-1", "approve", undefined);
    expect(okRegion()).toHaveTextContent("Request approved");
    act(() => fireEvent.click(screen.getByRole("button", { name: "Decline" })));
    expect(result.current.decisions.declining).toEqual({ id: "os-1", title: "Dune", requesterName: "Sam" });
    expect(reviewRequest).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
