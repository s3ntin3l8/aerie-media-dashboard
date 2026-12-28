import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useEmbedProbe, EMBED_LOAD_TIMEOUT_MS } from "@/components/hooks/useEmbedProbe";
import { PRELOAD_TIMEOUT_MS } from "@/components/portal/usePreloadQueue";

const svc = { id: "radarr", embeddable: true };

describe("useEmbedProbe — reload + reloadKey", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("starts in checking, soft-fails to unverified after the timeout", () => {
    const { result } = renderHook(() => useEmbedProbe(svc));
    expect(result.current.embedState).toBe("checking");
    act(() => void vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS));
    expect(result.current.embedState).toBe("unverified");
  });

  it("reload() resets to checking, bumps reloadKey, and restarts the timeout", () => {
    const { result } = renderHook(() => useEmbedProbe(svc));
    act(() => void vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS));
    expect(result.current.embedState).toBe("unverified");
    const key0 = result.current.reloadKey;

    act(() => result.current.reload());
    expect(result.current.embedState).toBe("checking");
    expect(result.current.reloadKey).toBe(key0 + 1);

    // The 12s race restarts — it must time out again, not be already-fired.
    act(() => void vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS - 1));
    expect(result.current.embedState).toBe("checking");
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current.embedState).toBe("unverified");
  });

  it("onLoad after reload wins the new race → ok", () => {
    const { result } = renderHook(() => useEmbedProbe(svc));
    act(() => void vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS));
    act(() => result.current.reload());
    act(() => result.current.onLoad());
    expect(result.current.embedState).toBe("ok");
    // A late timeout from the prior race must not flip an already-loaded frame.
    act(() => void vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS));
    expect(result.current.embedState).toBe("ok");
  });

  it("onError soft-fails immediately, before the timeout elapses", () => {
    const { result } = renderHook(() => useEmbedProbe(svc));
    act(() => result.current.onError());
    expect(result.current.embedState).toBe("unverified");
  });

  it("reloadKey is monotonically increasing across reloads", () => {
    const { result } = renderHook(() => useEmbedProbe(svc));
    const k0 = result.current.reloadKey;
    act(() => result.current.reload());
    act(() => result.current.reload());
    expect(result.current.reloadKey).toBe(k0 + 2);
  });
});

describe("useEmbedProbe — loading in advance", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const hook = () =>
    renderHook(({ background }) => useEmbedProbe(svc, { background }), { initialProps: { background: true } });

  it("has no sign-in time limit while hidden; it starts when the app is opened", () => {
    const { result, rerender } = hook();
    act(() => void vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS + 1_000));
    expect(result.current.embedState).toBe("checking");
    // Still loading: the same frame, with the limit counting from now.
    rerender({ background: false });
    expect(result.current.reloadKey).toBe(0);
    act(() => void vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS - 1));
    expect(result.current.embedState).toBe("checking");
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current.embedState).toBe("unverified");
  });

  it("shows an app that loaded in advance as it is", () => {
    const { result, rerender } = hook();
    act(() => result.current.onLoad());
    act(() => void vi.advanceTimersByTime(PRELOAD_TIMEOUT_MS));
    rerender({ background: false });
    expect(result.current.embedState).toBe("ok");
    expect(result.current.reloadKey).toBe(0);
  });

  it.each([
    ["never loaded", () => void vi.advanceTimersByTime(PRELOAD_TIMEOUT_MS)],
    ["reported an error", (onError: () => void) => onError()],
  ])("starts an app that %s over when it is opened", (_name, fail) => {
    const { result, rerender } = hook();
    act(() => fail(result.current.onError));
    expect(result.current.embedState).toBe("checking");
    expect(result.current.reloadKey).toBe(0);
    rerender({ background: false });
    expect(result.current.reloadKey).toBe(1);
    act(() => void vi.advanceTimersByTime(EMBED_LOAD_TIMEOUT_MS - 1));
    expect(result.current.embedState).toBe("checking");
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current.embedState).toBe("unverified");
  });
});
