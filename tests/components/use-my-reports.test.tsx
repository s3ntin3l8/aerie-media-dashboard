import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ role: "admin", realRole: "admin" }) }));

import { MY_REPORTS_POLL_MS, useMyReports } from "@/components/issues/useMyReports";

const good = { ok: true, linked: true, reports: [{ id: 1 }] };
let answer: () => Response;
const fetchMock = vi.fn(async () => answer());
const tick = () => act(async () => void (await vi.advanceTimersByTimeAsync(MY_REPORTS_POLL_MS)));

beforeEach(() => {
  vi.useFakeTimers();
  answer = () => Response.json(good);
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useMyReports", () => {
  it("keeps the last good list through failed polls", async () => {
    const { result } = renderHook(() => useMyReports(true));
    await act(async () => {});
    expect(result.current.data).toEqual(good);
    for (const failure of [() => new Response("", { status: 500 }), () => Response.json({ ok: false, linked: true, reports: [] }), () => Response.json({ items: [] })]) {
      answer = failure;
      await tick();
      expect(result.current.data).toEqual(good);
    }
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("says it couldn't read when nothing was read before", async () => {
    answer = () => {
      throw new Error("offline");
    };
    const { result } = renderHook(() => useMyReports(true));
    await act(async () => {});
    expect(result.current.data).toEqual({ ok: false, linked: true, reports: [] });
  });

  it("stops polling when disabled or gone", async () => {
    const view = renderHook(({ on }) => useMyReports(on), { initialProps: { on: true } });
    await act(async () => {});
    view.rerender({ on: false });
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(view.result.current.data).toBeNull();
    view.rerender({ on: true });
    await act(async () => {});
    view.unmount();
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
