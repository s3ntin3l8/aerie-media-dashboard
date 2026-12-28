// pinApps (scripts/demo/admin.mjs) also runs against older app code during a visual check, where
// the pin button may be missing. That must stay a warning: an unhandled rejection ends the demo.
import { afterEach, describe, expect, it, vi } from "vitest";
import { pinApps } from "../../scripts/demo/admin.mjs";
import { PINNED } from "../../scripts/demo/config.mjs";

const page = (click: () => Promise<void>, response: () => Promise<unknown>) => ({
  goto: vi.fn(async () => {}),
  waitForResponse: vi.fn(response),
  getByRole: () => ({ click }),
});

describe("pinApps", () => {
  const unhandled = vi.fn();
  afterEach(() => {
    process.off("unhandledRejection", unhandled);
    vi.restoreAllMocks();
  });

  it("pins every app in the list", async () => {
    const p = page(async () => {}, async () => ({}));
    await pinApps(p as never, "http://demo");
    expect(p.goto.mock.calls.map(([url]: unknown[]) => url)).toEqual(PINNED.map((id) => `http://demo/s/${id}`));
  });

  it("warns once and stops when there is no pin button, leaving no rejection behind", async () => {
    process.on("unhandledRejection", unhandled);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const late = () => new Promise((_, reject) => setTimeout(() => reject(new Error("no response")), 20));
    const p = page(async () => { throw new Error("no button"); }, late);
    await pinApps(p as never, "http://demo");
    await new Promise((r) => setTimeout(r, 60));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(p.goto).toHaveBeenCalledTimes(1);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
