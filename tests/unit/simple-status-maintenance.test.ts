import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { answerQuestions, type StatusInput, type StatusService } from "@/lib/data/simpleStatusAnswers";

const UNTIL = "2026-10-15T22:00:00.000Z";
const DOWN = [1, 0, 0];
const svc = (name: string, cat: StatusService["cat"], over: Partial<StatusService> = {}): StatusService => ({
  id: name.toLowerCase(), name, cat, fetches: false, visible: true, checks: [1, 1, 1], ...over,
});
const world = (over: Record<string, number[]> = {}) =>
  [svc("Plex", "stream"), svc("Jellyfin", "stream"), svc("Overseerr", "request"), svc("Radarr", "automation", { fetches: true })]
    .map((s) => ({ ...s, checks: over[s.name] ?? s.checks }));
const ask = (over: Partial<StatusInput> = {}) =>
  answerQuestions({ services: world(), diskLow: false, busy: false, checkedAt: "2026-10-15T10:00:00.000Z", maintenanceUntil: UNTIL, ...over });

describe("planned maintenance", () => {
  it("changes nothing while everything works", () => {
    const status = ask();
    expect(status.headline).toBe("Everything works");
    expect(status.plannedUntil).toBeUndefined();
    expect(status.answers.every((a) => a.tone === "ok")).toBe(true);
  });

  it("says planned break for what would raise an alarm, and leaves the rest", () => {
    const status = ask({ services: world({ Plex: DOWN, Jellyfin: DOWN, Radarr: DOWN }), busy: true });
    expect(status.plannedUntil).toBe(UNTIL);
    expect(status.headline).toBe("Planned break");
    expect(status.chip).toEqual({ tone: "planned", text: "Planned break", short: "Break" });
    expect(status.detail).toBe("Please try again later.");
    expect(status.answers.map((a) => [a.key, a.tone, a.word])).toEqual([
      ["watching", "planned", "Planned break"],
      ["requesting", "ok", "Working"],
      ["titles", "planned", "Planned break"],
      ["speed", "planned", "Planned break"],
    ]);
    expect(JSON.stringify(status)).not.toMatch(/ down|busy/);
  });

  it("still leads to what works", () => {
    const status = ask({ services: world({ Plex: DOWN }) });
    expect(status.link).toEqual({ label: "Open Jellyfin", href: "/s/jellyfin" });
    expect(ask({ services: world({ Overseerr: DOWN }) }).detail).toBe("You can watch as usual.");
  });

  it("shows the real problems without it", () => {
    const status = ask({ services: world({ Plex: DOWN }), maintenanceUntil: null });
    expect(status.headline).toBe("Plex isn't working right now");
  });
});
