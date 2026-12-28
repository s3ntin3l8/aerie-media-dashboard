import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { PRELOAD_KEY, setPreloadApps, usePreloadApps } from "@/components/portal/preloadSetting";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("the device setting for loading in advance", () => {
  it("is off by default, stored on the device, and follows another tab", () => {
    const { result, unmount } = renderHook(() => usePreloadApps());
    expect(result.current).toBe(false);
    act(() => setPreloadApps(true));
    expect(result.current).toBe(true);
    expect(localStorage.getItem(PRELOAD_KEY)).toBe("1");
    act(() => {
      localStorage.setItem(PRELOAD_KEY, "0");
      window.dispatchEvent(new StorageEvent("storage", { key: PRELOAD_KEY }));
    });
    expect(result.current).toBe(false);
    unmount();
  });

  it("still switches when storage is unavailable", () => {
    const denied = () => {
      throw new Error("denied");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(denied);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(denied);
    const { result } = renderHook(() => usePreloadApps());
    expect(result.current).toBe(false);
    act(() => setPreloadApps(true));
    expect(result.current).toBe(true);
    vi.restoreAllMocks();
    act(() => setPreloadApps(false));
    expect(result.current).toBe(false);
  });
});
