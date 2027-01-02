// ============================================================
// AERIE — what needs attention (pure, client-safe)
// The one list behind the System page's headline and cards and the
// top bar's "2 problems" for people with `system` write. It only reads
// the snapshot the person was sent, so it can't name anything they
// may not see.
// ============================================================
import { fmtBytes } from "@/lib/format";
import type { HealthIssue, Service, StorageMount, TraefikRoute } from "@/lib/types";

/** A disk counts from here; from `DISK_CRITICAL_PCT` it is critical. */
export const DISK_FULL_PCT = 90;
export const DISK_CRITICAL_PCT = 95;
/** A certificate that runs out within this many days needs a look. */
export const CERT_DAYS = 14;
const CERT_CRITICAL_DAYS = 3;

/** One failed check doesn't raise an alarm, two in a row do. */
export function isDown(checks: number[]): boolean {
  return checks.length >= 2 && checks.slice(-2).every((c) => c === 0);
}

export function failedInARow(checks: number[]): number {
  let n = 0;
  while (n < checks.length && checks[checks.length - 1 - n] === 0) n++;
  return n;
}

export interface Disk {
  name: string;
  usedBytes: number;
  totalBytes: number;
}

export function diskPct(d: Disk): number {
  return d.totalBytes > 0 ? Math.round((d.usedBytes / d.totalBytes) * 100) : 0;
}

export interface HostDisks {
  filesystems?: { mount: string; usedBytes: number; totalBytes: number }[];
  diskUsedBytes?: number | null;
  diskTotalBytes?: number | null;
}

/**
 * Every disk once. The server figures and Radarr/Sonarr often report the same disk under
 * different paths (a container's view), so one of theirs that matches in path, or in size and
 * fill level, is the same disk.
 */
export function systemDisks(metrics: HostDisks | null, storage: StorageMount[]): Disk[] {
  const host: Disk[] = (metrics?.filesystems ?? []).map((f) => ({ name: f.mount, usedBytes: f.usedBytes, totalBytes: f.totalBytes }));
  if (host.length === 0 && metrics?.diskTotalBytes) {
    host.push({ name: "Disk", usedBytes: metrics.diskUsedBytes ?? 0, totalBytes: metrics.diskTotalBytes });
  }
  const same = (a: Disk, b: Disk) =>
    a.name === b.name ||
    (Math.abs(a.totalBytes - b.totalBytes) <= a.totalBytes * 0.01 && Math.abs(a.usedBytes - b.usedBytes) <= a.totalBytes * 0.01);
  const others = storage
    .map((m) => ({ name: m.path, usedBytes: m.totalBytes - m.freeBytes, totalBytes: m.totalBytes }))
    .filter((d) => !host.some((h) => same(h, d)));
  return [...host, ...others].filter((d) => d.totalBytes > 0);
}

export type ProblemTone = "bad" | "warn";

export interface Problem {
  /** Stays the same for as long as the problem lasts: dismissals are remembered by it (lib/dismissals.ts). */
  key: string;
  kind: "service" | "key" | "disk" | "warning" | "cert";
  tone: ProblemTone;
  title: string;
  text: string;
  /** All of it in one line, for the list of dismissed ones. */
  line: string;
  /** The service it is about, if any. */
  serviceId?: string;
  /** Where to read how to fix it. */
  href?: string;
  /** The page inside the service's app where a warning is dealt with. */
  openAt?: string;
}

type Unlined = Omit<Problem, "line"> & { line?: string };

/** Fetches new titles: Radarr, Sonarr or a download client. */
const FETCHERS = ["radarr", "sonarr", "nzbget", "qbittorrent", "sabnzbd", "transmission", "deluge"];

/** What someone misses: while a service is down, or until it has a new key. */
export function consequence(s: Service, why: "down" | "key"): string {
  const is = (slug: string) => s.id === slug || s.logoSlug === slug;
  const pick = (down: string, key: string) => (why === "down" ? `${down} until it’s back.` : `${key} until it has a new one.`);
  if (is("bazarr")) return why === "down" ? "New titles arrive without subtitles until it’s back." : pick("", "Subtitles are missing");
  if (why === "key" && is("sonarr")) return pick("", "Series and their downloads are missing");
  if (why === "key" && is("radarr")) return pick("", "Movies and their downloads are missing");
  if (FETCHERS.some(is)) return pick("New titles may be delayed", "Its downloads are missing");
  if (s.cat === "stream") return pick("Watching through it may not work", "What is playing and newly added may be missing");
  if (s.cat === "request") return pick("New requests may not go through", "Requests are missing");
  if (s.cat === "monitor") return pick("Some figures or alerts may be missing", "Some figures or alerts are missing");
  return pick("Whatever depends on it may not work", "Whatever depends on it is missing");
}

const nameOfService = (id: string, services: Service[]) =>
  services.find((s) => s.id === id)?.name ?? id.charAt(0).toUpperCase() + id.slice(1);

function serviceProblems(services: Service[]): Unlined[] {
  return services
    .filter((s) => isDown(s.beats))
    .map((s) => ({
      key: `service:${s.id}`,
      kind: "service",
      tone: "bad",
      title: `${s.name} isn’t responding`,
      text: `It failed its last ${failedInARow(s.beats)} checks. ${consequence(s, "down")}`,
      serviceId: s.id,
    }));
}

function keyProblems(services: Service[]): Unlined[] {
  return services
    // A service that is down has its card already: one per service, and the key's follows once it answers.
    .filter((s) => s.keyRefused && !isDown(s.beats))
    .map((s) => ({
      key: `key:${s.id}`,
      kind: "key",
      tone: "bad",
      title: `${s.name} refuses its key`,
      text: consequence(s, "key"),
      serviceId: s.id,
    }));
}

function diskProblems(disks: Disk[]): Unlined[] {
  return disks
    .filter((d) => diskPct(d) >= DISK_FULL_PCT)
    .map((d) => ({
      key: `disk:${d.name}`,
      kind: "disk",
      tone: diskPct(d) >= DISK_CRITICAL_PCT ? "bad" : "warn",
      title: `${d.name} is ${diskPct(d)}% full`,
      text: `${fmtBytes(d.totalBytes - d.usedBytes)} of ${fmtBytes(d.totalBytes)} is free. Downloads and imports stop when the disk is full.`,
    }));
}

export const isWarning = (h: HealthIssue) => h.type.toLowerCase() !== "ok";

/** Some list every title they are about. */
const MESSAGE_IN_KEY = 1_000;

/** FNV-1a: tells two long messages apart that start the same. */
function shortHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** What a warning says, not where it stands in the list, which changes all the time. */
export function warningKey({ svc, source = "", message }: HealthIssue): string {
  const said = message.length > MESSAGE_IN_KEY ? `${message.slice(0, MESSAGE_IN_KEY)}…${shortHash(message)}` : message;
  return `warning:${svc}:${source}:${said}`;
}

/** Radarr and Sonarr have these pages. Of any other app the paths aren't known: it opens at its start. */
const HAS_SYSTEM_PAGES = ["radarr", "sonarr"];

function warningPage({ svc, source }: HealthIssue): string | undefined {
  if (!HAS_SYSTEM_PAGES.includes(svc)) return undefined;
  return source === "UpdateCheck" ? "/system/updates" : "/system/status";
}

/** Two that say the same are one; the worse of them counts. */
function warningProblems(issues: HealthIssue[], services: Service[]): Unlined[] {
  const byKey = new Map<string, Unlined>();
  for (const h of issues.filter(isWarning)) {
    const key = warningKey(h);
    const error = h.type.toLowerCase() === "error";
    if (byKey.has(key) && !error) continue;
    const name = nameOfService(h.svc, services);
    byKey.set(key, {
      key,
      kind: "warning",
      tone: error ? "bad" : "warn",
      title: `${name} reports ${error ? "an error" : "a warning"}`,
      text: h.message,
      line: h.message ? `${name}: ${h.message}` : undefined,
      serviceId: h.svc,
      href: h.wikiUrl,
      openAt: warningPage(h),
    });
  }
  return [...byKey.values()];
}

export const certKey = (cert: NonNullable<TraefikRoute["cert"]>) => `cert:${cert.domains.join(",")}|${cert.notAfter}`;

/** One card per certificate: a wildcard serves many services. */
function certProblems(services: Service[]): Unlined[] {
  const byCert = new Map<string, { days: number; services: Service[] }>();
  for (const s of services) {
    const cert = s.route?.cert;
    if (!cert || cert.daysRemaining >= CERT_DAYS) continue;
    const key = certKey(cert);
    const entry = byCert.get(key) ?? { days: cert.daysRemaining, services: [] };
    entry.services.push(s);
    byCert.set(key, entry);
  }
  return [...byCert].map(([key, { days, services: served }]) => {
    const who = served.length === 1 ? served[0].name : `${served[0].name} and ${served.length - 1} more`;
    const when = days < 0 ? "has expired" : days === 0 ? "expires today" : `expires in ${days} ${days === 1 ? "day" : "days"}`;
    return {
      key,
      kind: "cert",
      tone: days < CERT_CRITICAL_DAYS ? "bad" : "warn",
      title: `The certificate for ${who} ${when}`,
      text: "Browsers warn visitors once it has run out. Check that your proxy can renew it.",
      serviceId: served[0].id,
    };
  });
}

export interface SystemInput {
  services: Service[];
  disks: Disk[];
  arrHealth: HealthIssue[];
}

/** The most urgent first; otherwise services, keys, disks, warnings, certificates. */
export function systemProblems({ services, disks, arrHealth }: SystemInput): Problem[] {
  const all = [...serviceProblems(services), ...keyProblems(services), ...diskProblems(disks), ...warningProblems(arrHealth, services), ...certProblems(services)];
  return all.map((p) => ({ ...p, line: p.line ?? p.title })).sort((a, b) => Number(a.tone !== "bad") - Number(b.tone !== "bad"));
}

/** True when monitoring has at least one real check result. */
export const isMonitored = (s: Service) => s.beats.some((b) => b >= 0);

const WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** A count that starts a sentence: in words up to ten. */
export const numberWord = (n: number) => WORDS[n] ?? String(n);

export interface SystemSummary {
  tone: "ok" | "warn" | "unknown";
  headline: string;
  /** The short status in the top bar. */
  chip: string;
}

export function systemSummary(problems: Problem[], services: Service[]): SystemSummary {
  const n = problems.length;
  if (n > 0) {
    return {
      tone: "warn",
      headline: `${numberWord(n)} ${n === 1 ? "thing needs" : "things need"} you.`,
      chip: `${n} ${n === 1 ? "problem" : "problems"}`,
    };
  }
  // Nothing monitored is not the same as nothing wrong.
  return services.some(isMonitored)
    ? { tone: "ok", headline: "Everything works.", chip: "Everything works" }
    : { tone: "unknown", headline: "Can’t check right now.", chip: "Can't check right now" };
}
