// The shared TTL cache: a change made by a server action must show in the next read of a route.
import { afterEach, describe, expect, it, vi } from "vitest";
import { bustCache, cached, clearTtlCache } from "@/lib/integrations/clients/cache";

afterEach(() => clearTtlCache());

describe("bustCache", () => {
  it("reaches a second copy of the module, as Next loads one for actions and one for routes", async () => {
    vi.resetModules();
    const other = await import("@/lib/integrations/clients/cache");
    expect(other.cached).not.toBe(cached);
    await cached("list", 60_000, async () => "waiting");
    expect(await other.cached("list", 60_000, async () => "unused")).toBe("waiting");
    other.bustCache("list");
    expect(await cached("list", 60_000, async () => "declined")).toBe("declined");
  });

  it("doesn't let a read from before the change put the old value back", async () => {
    let answer = (_: string) => {};
    const old = cached("list", 60_000, () => new Promise<string>((resolve) => (answer = resolve)));
    bustCache("list");
    const fresh = await cached("list", 60_000, async () => "declined");
    answer("waiting");
    expect(await old).toBe("waiting");
    expect(fresh).toBe("declined");
    expect(await cached("list", 60_000, async () => "unused")).toBe("declined");
  });

  it("still shares one read between callers, and tries again after a failure", async () => {
    const read = vi.fn(async () => "value");
    expect(await Promise.all([cached("one", 60_000, read), cached("one", 60_000, read)])).toEqual(["value", "value"]);
    expect(read).toHaveBeenCalledTimes(1);
    await expect(cached("bad", 60_000, async () => Promise.reject(new Error("down")))).rejects.toThrow("down");
    expect(await cached("bad", 60_000, async () => "back")).toBe("back");
  });
});
