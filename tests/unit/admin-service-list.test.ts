import { describe, it, expect } from "vitest";
import { filterServices, howItOpens, listNames, orderServices, serviceHeading, whoSees } from "@/lib/admin/serviceList";
import type { Service } from "@/lib/types";

const svc = (name: string, over: Partial<Service> = {}): Service =>
  ({ id: name.toLowerCase(), name, cat: "automation", host: `${name.toLowerCase()}.test`, active: true, hasSecret: true, status: "up", beats: [1, 1], ...over }) as Service;
const down = (name: string, over: Partial<Service> = {}) => svc(name, { beats: [1, 0, 0], status: "down", ...over });

describe("orderServices", () => {
  it("puts services that don't respond first, the rest by name", () => {
    const list = [svc("Sonarr"), svc("Radarr"), down("Tautulli"), svc("qBittorrent"), down("Bazarr"), svc("Audiobookshelf", { hasSecret: false })];
    expect(orderServices(list).map((s) => s.name)).toEqual(["Bazarr", "Tautulli", "Audiobookshelf", "qBittorrent", "Radarr", "Sonarr"]);
  });

  it("doesn't raise a service that is turned off, or failed only once", () => {
    const list = [down("Zeta", { active: false }), svc("Yankee", { beats: [1, 0], status: "down" }), svc("Alpha")];
    expect(orderServices(list).map((s) => s.name)).toEqual(["Alpha", "Yankee", "Zeta"]);
  });
});

describe("filterServices", () => {
  const list = [svc("Sonarr", { host: "tv.example" }), svc("Radarr", { host: "films.example" })];
  it.each([["son", ["Sonarr"]], ["FILMS", ["Radarr"]], ["  ", ["Sonarr", "Radarr"]], ["plex", []]])("%j", (q, names) => {
    expect(filterServices(list, q).map((s) => s.name)).toEqual(names);
  });
});

describe("serviceHeading", () => {
  it("says every service is connected, and how many answer", () => {
    const h = serviceHeading([svc("A"), svc("B"), svc("C", { beats: [], status: "unknown" }), down("D", { active: false })]);
    expect(h).toMatchObject({ title: "Every service is connected.", answering: 2, checked: 2, down: [] });
  });

  it("says how many don't respond, and names them", () => {
    expect(serviceHeading([svc("A"), down("B")])).toMatchObject({ title: "One service isn’t responding.", answering: 1, checked: 2 });
    const two = serviceHeading([down("Zed"), down("Bee")]);
    expect(two.title).toBe("Two services aren’t responding.");
    expect(two.down.map((s) => s.name)).toEqual(["Bee", "Zed"]);
  });

  it("doesn't call services connected when none is checked", () => {
    const unchecked = svc("A", { beats: [], status: "unknown" });
    expect(serviceHeading([unchecked, down("B", { active: false })])).toMatchObject({ title: "No service is checked.", checked: 0 });
  });

  it("claims nothing about an empty list", () => {
    expect(serviceHeading([]).title).toBe("No services yet.");
  });

  it("joins names as a sentence does", () => {
    expect([listNames(["A"]), listNames(["A", "B"]), listNames(["A", "B", "C"])]).toEqual(["A", "A and B", "A, B and C"]);
  });
});

describe("whoSees", () => {
  const groups = [{ name: "guests", label: "Guests" }, { name: "admins", label: "Admins" }, { name: "helpers" }, { name: "friends", label: "Friends" }];
  const off = (groupName: string) => ({ serviceId: "plex", groupName, visible: false });

  it("names the groups in the usual order, never the admins", () => {
    expect(whoSees({ id: "plex", cat: "stream", active: true }, groups, [], "admins")).toBe("Friends, helpers, Guests");
    expect(whoSees({ id: "plex", cat: "stream", active: true }, groups, [off("helpers")], "admins")).toBe("Friends, Guests");
  });

  it("names no group for a turned-off service", () => {
    expect(whoSees({ id: "plex", cat: "stream", active: false }, groups, [], "admins")).toBe("Only admins");
  });

  it("follows a rule over the category's default", () => {
    const rules = [{ serviceId: "sonarr", groupName: "friends", visible: true }];
    expect(whoSees({ id: "sonarr", cat: "automation", active: true }, groups, rules, "admins")).toBe("Friends");
    expect(whoSees({ id: "radarr", cat: "automation", active: true }, groups, rules, "admins")).toBe("Only admins");
  });
});

describe("howItOpens", () => {
  it.each([
    [{ embeddable: false, keepAlive: true }, "In a new tab"],
    [{ embeddable: true, keepAlive: false }, "In Aerie"],
    [{ embeddable: true, keepAlive: true }, "In Aerie, stays open"],
  ])("%j → %s", (s, text) => expect(howItOpens(s)).toBe(text));
});
