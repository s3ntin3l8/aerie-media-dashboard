// ============================================================
// AERIE — is a push endpoint safe to call? (server-only)
// The address comes from the browser, so it must not reach anything
// inside the network (SSRF). Checked when a device is saved and again
// on every send, where the connection goes to the address checked here.
// ============================================================
import "server-only";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const MAX_ENDPOINT = 2048;
const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa"];

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved and broadcast
] as const) blocked.addSubnet(net, prefix, "ipv4");

// IPv6 is allowed by list: only global unicast. That leaves out ::, ::1, mapped and NAT64
// addresses, unique local, link-local and multicast. These parts of it are refused too.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
for (const [net, prefix] of [
  ["2001::", 23], // protocol assignments, Teredo
  ["2001:db8::", 32],
  ["2002::", 16], // 6to4, carries an IPv4 address
  ["3fff::", 20],
] as const) blocked.addSubnet(net, prefix, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return globalV6.check(address, "ipv6") && !blocked.check(address, "ipv6");
  return false;
}

export interface CheckedEndpoint {
  url: URL;
  address: string;
  family: 4 | 6;
}

export class EndpointError extends Error {}

/** The endpoint and the address to connect to. Throws `EndpointError` (whose text never holds the endpoint). */
export async function checkEndpoint(endpoint: unknown): Promise<CheckedEndpoint> {
  if (typeof endpoint !== "string" || endpoint.length > MAX_ENDPOINT) throw new EndpointError("not an address");
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new EndpointError("not an address");
  }
  if (url.protocol !== "https:") throw new EndpointError("not https");
  if (url.username || url.password) throw new EndpointError("has credentials");
  if (url.port) throw new EndpointError("not the default port");
  const host = url.hostname.replace(/\.$/, "");
  // The URL parser has already turned forms like 0x7f.1 into dotted addresses.
  if (host.startsWith("[") || isIP(host)) throw new EndpointError("an IP address, not a name");
  if (!host.includes(".") || LOCAL_SUFFIXES.some((s) => host.endsWith(s))) throw new EndpointError("a local name");

  let found: { address: string; family: number }[];
  try {
    found = await lookup(url.hostname, { all: true, verbatim: true });
  } catch {
    throw new EndpointError("the name does not resolve");
  }
  // One private address among public ones is enough to refuse.
  if (found.length === 0 || !found.every((a) => isPublicAddress(a.address))) throw new EndpointError("a private address");
  return { url, address: found[0].address, family: found[0].family === 6 ? 6 : 4 };
}
