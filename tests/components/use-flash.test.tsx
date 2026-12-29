import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FLASH_MS, useFlash } from "@/components/hooks/useFlash";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("useFlash", () => {
  it("a second message gets its full time", () => {
    const { result } = renderHook(() => useFlash());
    act(() => result.current[1]("one"));
    act(() => { vi.advanceTimersByTime(FLASH_MS - 100); });
    act(() => result.current[1]("two"));
    act(() => { vi.advanceTimersByTime(FLASH_MS - 100); });
    expect(result.current[0]).toBe("two");
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current[0]).toBeNull();
  });
  it("leaves no timer behind when the page closes", () => {
    const { result, unmount } = renderHook(() => useFlash());
    act(() => result.current[1]("one"));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
