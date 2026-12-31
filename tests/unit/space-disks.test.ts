import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { spaceDisks } from "@/lib/data/spaceDisks";
import type { Snapshot } from "@/lib/data/snapshot";

const TB = 1_099_511_627_776;
type Input = Parameters<typeof spaceDisks>[0];
const input = (over: Partial<Input> = {}): Input => ({
  services: [{ id: "radarr", cat: "automation", name: "Radarr", host: "radarr.test" }] as unknown as Snapshot["services"],
  metrics: { instance: "node-a", filesystems: [{ mount: "/data", usedBytes: 7 * TB, totalBytes: 10 * TB }] } as unknown as Snapshot["metrics"],
  storage: [
    { path: "/archive", label: "Archive", freeSpace: 0, totalBytes: 16 * TB, freeBytes: TB },
    { path: "/mnt/radarr/movies", label: "Movies", totalBytes: 4 * TB, freeBytes: 0 },
  ] as unknown as Snapshot["storage"],
  ...over,
});

describe("spaceDisks", () => {
  it("lists the server's disks and Radarr/Sonarr's together, the fullest first", () => {
    expect(spaceDisks(input(), () => true).map((d) => d.name)).toEqual(["/mnt/radarr/movies", "/archive", "/data"]);
  });

  it("leaves out a path that names a service the person may not see", () => {
    expect(spaceDisks(input(), () => false).map((d) => d.name)).toEqual(["/archive", "/data"]);
  });

  it("leaves out such a path among the server's figures too", () => {
    const metrics = {
      filesystems: [
        { mount: "/srv/radarr", usedBytes: 9 * TB, totalBytes: 10 * TB },
        { mount: "/data", usedBytes: 7 * TB, totalBytes: 10 * TB },
      ],
    } as unknown as Snapshot["metrics"];
    expect(spaceDisks(input({ metrics, storage: [] }), () => false).map((d) => d.name)).toEqual(["/data"]);
  });

  it("is empty when nothing reports a disk", () => {
    expect(spaceDisks(input({ metrics: null, storage: [] }), () => true)).toEqual([]);
  });
});
