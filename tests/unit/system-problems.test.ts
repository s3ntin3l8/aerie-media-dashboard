import { describe, it, expect } from "vitest";
import { diskPct, systemDisks, systemProblems, systemSummary, type SystemInput } from "@/lib/systemProblems";
import type { Service } from "@/lib/types";

const TB = 1_099_511_627_776;

const svc = (id: string, over: Partial<Service> = {}): Service =>
  ({ id, name: id.charAt(0).toUpperCase() + id.slice(1), cat: "automation", beats: [1, 1, 1], ...over }) as Service;

const cert = (daysRemaining: number, domains = ["*.example.test"]) =>
  ({ route: { cert: { daysRemaining, domains, notAfter: 100 + daysRemaining } } }) as unknown as Partial<Service>;

const find = (over: Partial<SystemInput>) => systemProblems({ services: [], disks: [], arrHealth: [], ...over });
const disk = (pct: number, name = "/data") => ({ name, usedBytes: pct * TB, totalBytes: 100 * TB });

describe("a service that doesn't respond", () => {
  it("needs two failed checks in a row, and says how many failed and what that means", () => {
    expect(find({ services: [svc("radarr", { beats: [1, 1, 0] })] })).toEqual([]);
    expect(find({ services: [svc("radarr", { beats: [1, 0, 0, 0] })] })).toEqual([
      expect.objectContaining({
        kind: "service", tone: "bad", serviceId: "radarr", title: "Radarr isn’t responding",
        text: "It failed its last 3 checks. New titles may be delayed until it’s back.",
      }),
    ]);
  });

  it.each([
    ["bazarr", "automation", "without subtitles"],
    ["plex", "stream", "Watching through it"],
    ["overseerr", "request", "New requests"],
    ["gatus", "monitor", "figures or alerts"],
    ["authentik", "infra", "depends on it"],
  ] as const)("words what %s means", (id, cat, words) => {
    expect(find({ services: [svc(id, { cat, beats: [0, 0] })] })[0].text).toContain(words);
  });

  it("says nothing about one without a reading", () => {
    expect(find({ services: [svc("radarr", { beats: [-1, -1, -1] })] })).toEqual([]);
  });
});

describe("a full disk", () => {
  it("is a problem from 90% and critical from 95%", () => {
    expect(find({ disks: [disk(89)] })).toEqual([]);
    expect(find({ disks: [disk(91)] })[0]).toMatchObject({ tone: "warn", title: "/data is 91% full" });
    expect(find({ disks: [disk(91)] })[0].text).toMatch(/^9\.0 TB of 100\.0 TB is free\./);
    expect(find({ disks: [disk(95)] })[0].tone).toBe("bad");
  });

  it("counts a disk once when the server and Radarr both report it", () => {
    const disks = systemDisks({ filesystems: [{ mount: "/mnt/media", usedBytes: 91 * TB, totalBytes: 100 * TB }] }, [
      { path: "/data/media", label: "", freeBytes: 9 * TB, totalBytes: 100 * TB },
      { path: "/data/other", label: "", freeBytes: 50 * TB, totalBytes: 100 * TB },
    ]);
    expect(disks.map((d) => [d.name, diskPct(d)])).toEqual([["/mnt/media", 91], ["/data/other", 50]]);
  });

  it("falls back to the server's single disk, and leaves empty mounts out", () => {
    expect(systemDisks({ diskUsedBytes: 5, diskTotalBytes: 10 }, [{ path: "/x", label: "", freeBytes: 0, totalBytes: 0 }])).toEqual([
      { name: "Disk", usedBytes: 5, totalBytes: 10 },
    ]);
    expect(systemDisks(null, [])).toEqual([]);
  });
});

describe("warnings from Radarr and Sonarr", () => {
  it("lists warnings and errors with their documentation, not the ok ones", () => {
    const found = find({
      services: [svc("sonarr", { name: "Sonarr TV" })],
      arrHealth: [
        { svc: "sonarr", type: "warning", message: "Indexer slow", wikiUrl: "https://wiki.test/x" },
        { svc: "radarr", type: "error", message: "No download client" },
        { svc: "radarr", type: "ok", message: "" },
      ],
    });
    expect(found.map((p) => [p.tone, p.title, p.text, p.href])).toEqual([
      ["bad", "Radarr reports an error", "No download client", undefined],
      ["warn", "Sonarr TV reports a warning", "Indexer slow", "https://wiki.test/x"],
    ]);
  });
});

describe("a certificate about to run out", () => {
  it("is a problem under 14 days, once per certificate", () => {
    expect(find({ services: [svc("plex", cert(14))] })).toEqual([]);
    const found = find({ services: [svc("plex", cert(9)), svc("sonarr", cert(9)), svc("radarr", cert(1, ["radarr.test"]))] });
    expect(found.map((p) => [p.tone, p.title])).toEqual([
      ["bad", "The certificate for Radarr expires in 1 day"],
      ["warn", "The certificate for Plex and 1 more expires in 9 days"],
    ]);
  });

  it.each([[0, "expires today"], [-2, "has expired"]])("words %i days left", (days, words) => {
    expect(find({ services: [svc("plex", cert(days))] })[0].title).toContain(words);
  });
});

describe("the order", () => {
  it("puts the critical ones first", () => {
    const found = find({
      services: [svc("radarr", { beats: [0, 0] })],
      disks: [disk(91)],
      arrHealth: [{ svc: "sonarr", type: "warning", message: "w" }],
    });
    expect(found.map((p) => p.kind)).toEqual(["service", "disk", "warning"]);
    expect(find({ disks: [disk(91, "/a"), disk(99, "/b")] }).map((p) => p.title)).toEqual(["/b is 99% full", "/a is 91% full"]);
  });
});

describe("the headline", () => {
  const two = find({ disks: [disk(91, "/a"), disk(92, "/b")] });

  it("says how many things need attention", () => {
    expect(systemSummary(two, [])).toEqual({ tone: "warn", headline: "Two things need you.", chip: "2 problems" });
    expect(systemSummary(two.slice(1), []).headline).toBe("One thing needs you.");
    expect(systemSummary(Array(11).fill(two[0]), []).headline).toBe("11 things need you.");
  });

  it("only says everything works when something is monitored", () => {
    expect(systemSummary([], [svc("plex")])).toMatchObject({ tone: "ok", headline: "Everything works." });
    expect(systemSummary([], [svc("plex", { beats: [-1] })])).toMatchObject({ tone: "unknown", headline: "Can’t check right now." });
  });
});

describe("a service that refuses its key", () => {
  it("is a problem that leads to its page and says what is missing", () => {
    expect(find({ services: [svc("sonarr", { name: "Sonarr", keyRefused: true })] })).toEqual([
      { key: "key:sonarr", kind: "key", tone: "bad", serviceId: "sonarr", title: "Sonarr refuses its key", line: "Sonarr refuses its key", text: "Series and their downloads are missing until it has a new one." },
    ]);
  });

  it("has one card while it is also down, and the key's once it answers", () => {
    const refused = { keyRefused: true };
    expect(find({ services: [svc("sonarr", { ...refused, beats: [0, 0] })] }).map((p) => p.key)).toEqual(["service:sonarr"]);
    // One failed check raises no card of its own, so the key's stays.
    expect(find({ services: [svc("sonarr", { ...refused, beats: [1, 0] })] }).map((p) => p.key)).toEqual(["key:sonarr"]);
  });

  it.each([
    ["radarr", "automation", "Movies and their downloads are missing"],
    ["qbittorrent", "automation", "Its downloads are missing"],
    ["bazarr", "automation", "Subtitles are missing"],
    ["jellyfin", "stream", "What is playing and newly added may be missing"],
    ["overseerr", "request", "Requests are missing"],
    ["tautulli", "monitor", "Some figures or alerts are missing"],
    ["portainer", "infra", "Whatever depends on it is missing"],
  ] as const)("says what is missing for %s", (id, cat, missing) => {
    expect(find({ services: [svc(id, { cat, keyRefused: true })] })[0].text).toBe(`${missing} until it has a new one.`);
  });
});

describe("where a warning is dealt with", () => {
  it.each([
    ["sonarr", "UpdateCheck", "/system/updates"],
    ["radarr", "UpdateCheck", "/system/updates"],
    ["radarr", "IndexerStatusCheck", "/system/status"],
    ["sonarr", undefined, "/system/status"],
    ["listenarr", "UpdateCheck", undefined],
  ] as const)("is %s’s own page for %s", (id, source, openAt) => {
    expect(find({ arrHealth: [{ svc: id, type: "warning", source, message: "m" }] })[0].openAt).toBe(openAt);
  });
});
