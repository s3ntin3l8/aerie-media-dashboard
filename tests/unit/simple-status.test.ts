import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { answerQuestions, isDown, type StatusInput, type StatusService } from "@/lib/data/simpleStatusAnswers";

const AT = "2026-10-15T10:00:00.000Z";
const UP = [1, 1, 1];
const DOWN = [1, 0, 0];

const svc = (name: string, cat: StatusService["cat"], over: Partial<StatusService> = {}): StatusService => ({
  id: name.toLowerCase(), name, cat, fetches: false, visible: true, checks: UP, ...over,
});
const fetcher = (name: string, over: Partial<StatusService> = {}) => svc(name, "automation", { fetches: true, ...over });

const world = (over: Record<string, Partial<StatusService>> = {}): StatusService[] =>
  [svc("Plex", "stream"), svc("Jellyfin", "stream"), svc("Overseerr", "request"), fetcher("Radarr"), fetcher("qBittorrent")].map((s) => ({
    ...s,
    ...over[s.name],
  }));

const ask = (over: Partial<StatusInput> = {}) => answerQuestions({ services: world(), diskLow: false, busy: false, checkedAt: AT, ...over });
const row = (status: ReturnType<typeof ask>, key: string) => status.answers.find((a) => a.key === key);

describe("failed checks", () => {
  it("does not raise an alarm for one, and does for two in a row", () => {
    expect(isDown([1, 1, 0])).toBe(false);
    expect(isDown([1, 0, 1])).toBe(false);
    expect(isDown([1, 0, 0])).toBe(true);
    expect(isDown([0])).toBe(false);
    expect(row(ask({ services: world({ Plex: { checks: [1, 1, 0] } }) }), "watching")?.tone).toBe("ok");
    expect(row(ask({ services: world({ Plex: { checks: DOWN } }) }), "watching")?.tone).toBe("warn");
  });
});

describe("all well", () => {
  it("answers all four questions", () => {
    const status = ask();
    expect(status.answers.map((a) => [a.title, a.word, a.text])).toEqual([
      ["Watching", "Working", "Plex and Jellyfin are up."],
      ["Requesting", "Working", "Ask for anything you like."],
      ["New titles", "Working", "Downloads are arriving normally."],
      ["Speed", "Good", "The server isn't busy."],
    ]);
    expect(status.headline).toBe("Everything works");
    expect(status.chip).toEqual({ tone: "ok", text: "All good", short: "All good" });
    expect(status.problems).toBe(0);
    expect(status.link).toBeUndefined();
    expect(status.checkedAt).toBe(AT);
  });
});

describe("watching", () => {
  it("is partly working with one of two down, and leads to the other", () => {
    const status = ask({ services: world({ Plex: { checks: DOWN } }) });
    expect(row(status, "watching")).toMatchObject({ word: "Partly working", text: "Plex is down. Jellyfin is up." });
    expect(status.headline).toBe("Plex isn't working right now");
    expect(status.detail).toBe("Jellyfin still works, so you can keep watching there.");
    expect(status.link).toEqual({ label: "Open Jellyfin", href: "/s/jellyfin" });
    expect(status.chip.text).toBe("Plex is partly down");
    expect(status.problems).toBe(1);
  });

  it("is not working with all down, and says what still is", () => {
    const status = ask({ services: world({ Plex: { checks: DOWN }, Jellyfin: { checks: DOWN } }) });
    expect(row(status, "watching")).toMatchObject({ tone: "bad", word: "Not working", text: "Plex and Jellyfin are down." });
    expect(status.headline).toBe("Watching isn't working right now");
    expect(status.detail).toBe("You can still ask for new titles.");
    expect(status.link).toBeUndefined();
    expect(status.problems).toBe(2);
  });

  it("asks to try later when requests are down too", () => {
    const status = ask({ services: world({ Plex: { checks: DOWN }, Jellyfin: { checks: DOWN }, Overseerr: { checks: DOWN } }) });
    expect(status.detail).toBe("Please try again later.");
  });
});

describe("requesting", () => {
  it("is not working when the request service is down", () => {
    const status = ask({ services: world({ Overseerr: { checks: DOWN } }) });
    expect(row(status, "requesting")).toMatchObject({ tone: "bad", word: "Not working right now", text: "Overseerr is down." });
    expect(status.headline).toBe("Requests aren't working right now");
    expect(status.detail).toBe("You can watch as usual.");
    expect(status.chip.text).toBe("Requests are down");
  });

  it("is partly working while another one is up", () => {
    const status = ask({ services: [...world({ Overseerr: { checks: DOWN } }), svc("Jellyseerr", "request"), ] });
    expect(row(status, "requesting")?.word).toBe("Partly working");
    expect(status.headline).toBe("Some requests aren't working right now");
  });
});

describe("new titles", () => {
  it("is delayed when a download client is down", () => {
    const status = ask({ services: world({ qBittorrent: { checks: DOWN } }) });
    expect(row(status, "titles")).toMatchObject({ word: "Delayed", text: "qBittorrent is down. Your requests are saved." });
    expect(status.headline).toBe("You can watch as usual");
    expect(status.detail).toBe("New titles may take longer to arrive.");
    expect(status.chip).toEqual({ tone: "warn", text: "New titles delayed", short: "Delayed" });
  });

  it("is delayed when a disk is nearly full", () => {
    const status = ask({ diskLow: true });
    expect(row(status, "titles")?.text).toBe("The server is nearly out of space. Your requests are saved.");
    expect(status.problems).toBe(1);
  });

  it("doesn't promise watching when nothing watched is monitored", () => {
    const status = ask({ services: [fetcher("Radarr", { checks: DOWN })] });
    expect(status.headline).toBe("New titles are delayed");
    expect(status.detail).toBe("Your requests are saved.");
  });
});

describe("speed", () => {
  it("says when the server is busy", () => {
    const status = ask({ busy: true });
    expect(row(status, "speed")).toMatchObject({ word: "Busy", text: "The server is busy, so playback may stutter." });
    expect(status.headline).toBe("The server is busy");
    expect(status.problems).toBe(1);
  });
});

describe("the headline", () => {
  it("takes watching, then requesting, then new titles, then speed", () => {
    const all = { Plex: { checks: DOWN }, Overseerr: { checks: DOWN }, Radarr: { checks: DOWN } };
    expect(ask({ services: world(all), busy: true }).headline).toBe("Plex isn't working right now");
    expect(ask({ services: world({ ...all, Plex: {} }), busy: true }).headline).toBe("Requests aren't working right now");
    expect(ask({ services: world({ Radarr: { checks: DOWN } }), busy: true }).headline).toBe("You can watch as usual");
  });
});

describe("what isn't monitored", () => {
  it("leaves a question out", () => {
    const status = ask({ services: [svc("Plex", "stream"), svc("Overseerr", "request", { checks: [] })], busy: null });
    expect(status.answers.map((a) => a.key)).toEqual(["watching"]);
  });

  it("can't check when no service has a reading, even with other figures", () => {
    const status = ask({ services: world().map((s) => ({ ...s, checks: [] })), diskLow: true });
    expect(status).toMatchObject({ headline: "Can't check right now", answers: [], problems: 0 });
    expect(status.chip.tone).toBe("unknown");
  });

  it("can't check when what is monitored answers no question", () => {
    expect(ask({ services: [svc("Grafana", "monitor")], busy: null }).headline).toBe("Can't check right now");
  });
});

describe("hidden services", () => {
  it("describes them instead of naming them", () => {
    const status = ask({ services: world({ qBittorrent: { checks: DOWN, visible: false } }) });
    expect(row(status, "titles")?.text).toBe("Part of the download system is down. Your requests are saved.");
    expect(JSON.stringify(status)).not.toMatch(/qbittorrent/i);
  });

  it("describes a hidden stream and request service too, without a link to it", () => {
    const hidden = { visible: false };
    const one = ask({ services: world({ Plex: { ...hidden, checks: DOWN }, Jellyfin: hidden }) });
    expect(row(one, "watching")?.text).toBe("Part of the streaming system is down. The rest is up.");
    expect(one.headline).toBe("Part of the streaming system isn't working right now");
    expect(one.detail).toBe("The rest still works, so you can keep watching.");
    expect(one.link).toBeUndefined();
    expect(one.chip.text).toBe("Watching is partly down");
    const none = ask({ services: world({ Plex: hidden, Jellyfin: hidden, Overseerr: { ...hidden, checks: DOWN } }) });
    expect(row(none, "watching")?.text).toBe("Everything for watching is up.");
    expect(row(none, "requesting")?.text).toBe("Part of the request system is down.");
    expect(JSON.stringify(none)).not.toMatch(/plex|jellyfin|overseerr/i);
  });

  it("joins named and unnamed ones", () => {
    const services = [...world({ Plex: { checks: DOWN }, Jellyfin: { checks: DOWN, visible: false } })];
    expect(row(ask({ services }), "watching")?.text).toBe("Plex and part of the streaming system are down.");
  });
});
