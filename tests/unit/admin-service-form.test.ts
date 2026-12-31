import { describe, it, expect } from "vitest";
import {
  BLANK_SERVICE, formFromService, foundPrefill, foundServicePath, newVisibility, prefillFromQuery,
  savedService, serviceInput, splitAddress,
} from "@/lib/admin/serviceForm";
import type { Service } from "@/lib/types";

const service = {
  id: "sonarr", name: "Sonarr", cat: "automation", icon: "live_tv", host: "sonarr.test", scheme: "https",
  internalUrl: "http://sonarr:8989", embeddable: true, keepAlive: true, active: true, status: "up",
  uptime: 99, ms: 4, beats: [1], version: "4.0", hasSecret: true,
  forwardAuthConfig: { method: "bearer", username: "svc", tokenUrl: "https://a.test/token", clientId: "c" },
} as Service;

describe("a service's form", () => {
  it("never holds a secret, and splits the internal address", () => {
    expect(formFromService(service)).toMatchObject({
      apiKey: "", forwardAuthPassword: "", internalScheme: "http", internalUrl: "sonarr:8989",
      forwardAuthMethod: "bearer", forwardAuthUsername: "svc",
    });
  });

  it("sends an empty internal address as null and drops the label of a hidden spotlight", () => {
    const input = serviceInput("x", { ...BLANK_SERVICE, name: " X ", host: " x.test ", icon: "Not an icon", centralLabel: "Go" });
    expect(input).toMatchObject({ name: "X", host: "x.test", baseUrl: "https://x.test", internalUrl: null, icon: "dns", centralLabel: null });
  });

  it("reads after saving as it will on the server", () => {
    const form = { ...formFromService(service), apiKey: "", forwardAuthMethod: "remove" as const, version: "" };
    expect(savedService("sonarr", form, service, true)).toMatchObject({
      hasSecret: true, forwardAuthConfig: undefined, version: "4.0", status: "up", canRestart: true,
    });
    const fresh = savedService("new-one", { ...BLANK_SERVICE, name: "N", host: "n.test", forwardAuthMethod: "basic", forwardAuthUsername: "u", forwardAuthPassword: "p" }, null, false);
    expect(fresh).toMatchObject({ hasSecret: false, status: "unknown", canRestart: false, forwardAuthConfig: { method: "basic", username: "u" } });
    expect(fresh.forwardAuthConfig).not.toHaveProperty("password");
  });

  it("shows friends only what is for watching and asking, and guests nothing", () => {
    const groups = [{ name: "admins" }, { name: "friends" }, { name: "guests" }, { name: "helpers" }];
    expect(newVisibility(groups, "admins", "infra")).toEqual({ admins: true, friends: false, guests: false, helpers: true });
    expect(newVisibility(groups, "admins", "stream").friends).toBe(true);
  });

  it("splits an address, with a fallback scheme for one typed without", () => {
    expect(splitAddress("HTTP://a:1", "https")).toEqual({ scheme: "http", rest: "a:1" });
    expect(splitAddress("a.test", "https")).toEqual({ scheme: "https", rest: "a.test" });
  });
});

describe("a found address", () => {
  it("travels in the link and is read back", () => {
    const path = foundServicePath({ hosts: ["jellyfin.lan:8096"], tls: false });
    const query = Object.fromEntries(new URL(path, "http://x").searchParams);
    expect(prefillFromQuery(query)).toEqual(foundPrefill("jellyfin.lan:8096", false));
    expect(prefillFromQuery(query)).toMatchObject({ name: "jellyfin", scheme: "http", cat: "stream", logoSlug: "jellyfin" });
  });

  it.each(["", "a b", "a.test/path", "user@a.test", "javascript:alert(1)", `${"a".repeat(260)}.test`])("ignores %j", (host) => {
    expect(prefillFromQuery({ host })).toBeUndefined();
  });

  it("ignores a repeated parameter", () => {
    expect(prefillFromQuery({ host: ["a.test", "b.test"] })).toBeUndefined();
  });
});
