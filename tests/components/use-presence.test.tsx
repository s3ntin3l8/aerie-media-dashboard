import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withMotion } from "../motion";
import { usePresence } from "@/components/hooks/usePresence";

beforeEach(() => {
  vi.useFakeTimers();
  withMotion();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const draw = (open: boolean) => {
  const view = renderHook(({ open }) => {
    return usePresence(open, 200);
  }, { initialProps: { open } });
  return { ...view, set: (next: boolean) => view.rerender({ open: next }) };
};

const GONE = { mounted: false, leaving: false };
const HERE = { mounted: true, leaving: false };
const LEAVING = { mounted: true, leaving: true };

describe("usePresence", () => {
  it("is there as soon as it opens, and for the given time after it closes", () => {
    const { result, set } = draw(false);
    expect(result.current).toEqual(GONE);
    set(true);
    expect(result.current).toEqual(HERE);
    set(false);
    expect(result.current).toEqual(LEAVING);
    wait(199);
    expect(result.current).toEqual(LEAVING);
    wait(1);
    expect(result.current).toEqual(GONE);
  });

  it("turns around when opened again while leaving, and gets its full time the next time", () => {
    const { result, set } = draw(true);
    set(false);
    wait(150);
    set(true);
    expect(result.current).toEqual(HERE);
    wait(1000);
    expect(result.current).toEqual(HERE);
    set(false);
    wait(199);
    expect(result.current).toEqual(LEAVING);
    wait(1);
    expect(result.current).toEqual(GONE);
  });

  it("leaves at once with reduced motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" }));
    const { result, set } = draw(true);
    expect(result.current).toEqual(HERE);
    set(false);
    expect(result.current).toEqual(GONE);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves no timer behind when the page closes", () => {
    const { set, unmount } = draw(true);
    set(false);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
