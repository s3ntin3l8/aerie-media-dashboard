import { describe, it, expect } from "vitest";
import { connectionOf } from "@/lib/admin/connection";

const service = (over: Partial<Parameters<typeof connectionOf>[0]> = {}) => ({
  id: "sonarr",
  name: "Sonarr",
  active: true,
  hasSecret: true,
  status: "up" as const,
  beats: [1, 1],
  ...over,
});
const text = (over: Parameters<typeof service>[0]) => connectionOf(service(over))?.text ?? null;

describe("connectionOf", () => {
  it.each([
    ["a key and a passing check", {}, "Connected"],
    ["two failed checks in a row", { beats: [1, 0, 0] }, "Not responding"],
    ["one failed check", { status: "down" as const, beats: [1, 1, 0] }, "Last check failed"],
    ["turned off, even while failing", { active: false, beats: [0, 0] }, "Turned off"],
    ["a key and no check", { status: "unknown" as const, beats: [-1, -1] }, "Key saved, not checked"],
    ["no key where one is needed", { hasSecret: false }, "No key, opens only"],
    ["no key, down", { hasSecret: false, beats: [0, 0] }, "Not responding"],
    ["no key needed, checked", { id: "gatus", name: "Gatus", hasSecret: false }, "Connected"],
    ["no key needed, not checked", { id: "gatus", name: "Gatus", hasSecret: false, status: "unknown" as const }, null],
    ["a Traefik under another logo", { id: "edge", name: "Traefik edge", hasSecret: false }, "Connected"],
  ])("%s", (_case, over, expected) => {
    expect(text(over)).toBe(expected);
  });

  it("goes by the logo for a renamed service that needs no key", () => {
    expect(text({ id: "checks", name: "Checks", logoSlug: "gatus", hasSecret: false })).toBe("Connected");
  });

  it.each(["down", "degraded"] as const)("gives no green tick while the last check says %s", (status) => {
    expect(connectionOf(service({ status, beats: [1, 1, 0] }))?.tone).toBe("quiet");
  });

  it("marks only what is wrong as bad", () => {
    expect(connectionOf(service({ beats: [0, 0] }))).toMatchObject({ kind: "down", tone: "bad" });
    expect(connectionOf(service())).toMatchObject({ kind: "connected", tone: "good" });
  });
});
