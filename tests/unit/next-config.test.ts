import { afterEach, describe, expect, it, vi } from "vitest";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import config from "@/next.config";

afterEach(() => void vi.unstubAllEnvs());

describe("next.config", () => {
  it("names a build, the same one each time it is loaded", () => {
    vi.stubEnv("AERIE_BUILD_ID", "");
    const first = config(PHASE_PRODUCTION_BUILD).env!.NEXT_PUBLIC_AERIE_BUILD;
    expect(first).toBeTruthy();
    expect(config(PHASE_PRODUCTION_BUILD).env!.NEXT_PUBLIC_AERIE_BUILD).toBe(first);
  });

  it("names none in development, so nothing is stored there", () => {
    expect(config(PHASE_DEVELOPMENT_SERVER).env).toBeUndefined();
  });

  it("sends the removed widget page to the start page, for good", async () => {
    const rules = await config(PHASE_PRODUCTION_BUILD).redirects!();
    expect(rules).toEqual([{ source: "/dashboard", destination: "/", permanent: true }]);
  });

  it("keeps the service worker out of the HTTP cache", async () => {
    const rules = await config(PHASE_PRODUCTION_BUILD).headers!();
    expect(rules).toEqual([{ source: "/sw.js", headers: [{ key: "Cache-Control", value: expect.stringContaining("no-store") }] }]);
  });
});
