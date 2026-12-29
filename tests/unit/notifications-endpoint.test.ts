// The browser names the address the server will call: only public https hosts.
import { beforeEach, describe, expect, it, vi } from "vitest";

const lookup = vi.fn();
vi.mock("node:dns/promises", () => ({ lookup: (...a: unknown[]) => lookup(...a) }));

import { checkEndpoint, isPublicAddress } from "@/lib/notifications/endpoint";
import { isAppPath } from "@/lib/notifications/path";

// Braces: a function returned from a hook would be run as its teardown.
beforeEach(() => {
  lookup.mockReset().mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
});

describe("checkEndpoint", () => {
  it("accepts a public https host and gives the address to connect to", async () => {
    const found = await checkEndpoint("https://push.example.com/send/abc?x=1");
    expect(found).toMatchObject({ address: "93.184.216.34", family: 4 });
    expect(found.url.hostname).toBe("push.example.com");
    lookup.mockResolvedValue([{ address: "2606:4700::1111", family: 6 }]);
    expect((await checkEndpoint("https://push.example.com/a")).family).toBe(6);
  });

  it.each([
    ["not a string", 7],
    ["not a URL", "nope"],
    ["too long", `https://push.example.com/${"a".repeat(3000)}`],
    ["http", "http://push.example.com/a"],
    ["another scheme", "file:///etc/passwd"],
    ["credentials", "https://user:pw@push.example.com/a"],
    ["a port", "https://push.example.com:8443/a"],
    ["an IPv4 literal", "https://93.184.216.34/a"],
    ["a hex IPv4 literal", "https://0x7f.0.0.1/a"],
    ["a numeric IPv4 literal", "https://2130706433/a"],
    ["an IPv6 literal", "https://[2606:4700::1111]/a"],
    ["a single label", "https://traefik/a"],
    ["localhost", "https://localhost/a"],
    ["a .local name", "https://nas.local/a"],
    ["a .internal name with a trailing dot", "https://db.svc.internal./a"],
  ])("refuses %s without resolving it", async (_name, endpoint) => {
    await expect(checkEndpoint(endpoint)).rejects.toThrow();
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each([
    "127.0.0.1", "0.0.0.0", "10.1.2.3", "172.16.0.9", "172.31.255.1", "192.168.1.10", "169.254.169.254", "100.64.0.1",
    "224.0.0.1", "255.255.255.255", "198.18.0.1", "::", "::1", "fd00::1", "fc00::1", "fe80::1", "ff02::1",
    "::ffff:127.0.0.1", "::ffff:93.184.216.34", "64:ff9b::a00:1", "2002:a00:1::", "2001:db8::1", "2001::1",
  ])("refuses a name that resolves to %s", async (address) => {
    lookup.mockResolvedValue([{ address, family: address.includes(":") ? 6 : 4 }]);
    await expect(checkEndpoint("https://push.example.com/a")).rejects.toThrow("private address");
  });

  it("refuses when only one of several addresses is private, or there is none", async () => {
    lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.1", family: 4 }]);
    await expect(checkEndpoint("https://push.example.com/a")).rejects.toThrow("private");
    lookup.mockResolvedValue([]);
    await expect(checkEndpoint("https://push.example.com/a")).rejects.toThrow("private");
  });

  it("refuses a name that doesn't resolve, without repeating the lookup's error", async () => {
    lookup.mockImplementation(() => Promise.reject(new Error("ENOTFOUND push.example.com")));
    await expect(checkEndpoint("https://push.example.com/secret")).rejects.toThrow("the name does not resolve");
  });

  it("knows public from private, and nothing that isn't an address", () => {
    expect(isPublicAddress("8.8.8.8")).toBe(true);
    expect(isPublicAddress("2a00:1450::1")).toBe(true);
    expect(isPublicAddress("example.com")).toBe(false);
  });
});

describe("isAppPath", () => {
  it.each(["/", "/requests?view=yours", "/s/sonarr#x"])("allows %s", (path) => expect(isAppPath(path)).toBe(true));
  it.each([undefined, "", "requests", "https://evil.example/", "//evil.example", "/\\evil.example", "/\t/evil.example", "javascript:alert(1)", `/${"a".repeat(1100)}`])(
    "refuses %j",
    (path) => expect(isAppPath(path)).toBe(false),
  );
});
