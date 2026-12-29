// ============================================================
// AERIE — the four questions, answered in plain words (server-only)
// A pure function over plain inputs: lib/data/simpleStatus.ts reads them.
// ============================================================
import "server-only";
import { cantCheck, type SimpleStatus, type StatusAnswer, type StatusTone } from "@/lib/simpleStatus";
import { isDown } from "@/lib/systemProblems";
import type { Category } from "@/lib/types";

export interface StatusService {
  id: string;
  name: string;
  cat: Category;
  /** Fetches new titles: Radarr, Sonarr or a download client. */
  fetches: boolean;
  /** May this person see it? Only then is it named. */
  visible: boolean;
  /** Real check results, oldest first (1 passed, 0 failed). Empty when nothing monitors it. */
  checks: number[];
}

export interface StatusInput {
  services: StatusService[];
  /** A disk with less than 5% free. */
  diskLow: boolean;
  /** Processor load above 90% for 5 minutes; null when nothing measures it. */
  busy: boolean | null;
  /** ISO end of the planned maintenance going on now; null without one. */
  maintenanceUntil?: string | null;
  checkedAt: string;
}

interface Group {
  all: StatusService[];
  down: StatusService[];
  up: StatusService[];
}

const group = (services: StatusService[]): Group => ({
  all: services,
  down: services.filter((s) => isDown(s.checks)),
  up: services.filter((s) => !isDown(s.checks)),
});

const list = (parts: string[]) => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The visible ones by name; the others, together, as `other`. */
function subject(services: StatusService[], other: string) {
  const names = services.filter((s) => s.visible).map((s) => s.name);
  const parts = names.length < services.length ? [...names, other] : names;
  // Only our own words get a capital: a name is written as it is ("qBittorrent").
  const text = list(parts);
  return { text: names.length > 0 ? text : capital(text), plural: parts.length > 1 };
}

const isAre = (s: { plural: boolean }) => (s.plural ? "are" : "is");

/** "X is down." for the ones that are. */
function downSentence(g: Group, other: string): string {
  const s = subject(g.down, other);
  return `${s.text} ${isAre(s)} down.`;
}

const answer = (key: StatusAnswer["key"], title: string, tone: StatusTone, word: string, text: string): StatusAnswer => ({
  key, title, tone, word, text,
});

const STREAMING = "part of the streaming system";

function watching(g: Group): StatusAnswer {
  const make = (tone: StatusTone, word: string, text: string) => answer("watching", "Watching", tone, word, text);
  const named = g.up.filter((s) => s.visible);
  const up = named.length > 0 ? `${list(named.map((s) => s.name))} ${named.length > 1 ? "are" : "is"} up.` : "";
  if (g.down.length === 0) return make("ok", "Working", up || "Everything for watching is up.");
  if (g.up.length === 0) return make("bad", "Not working", downSentence(g, STREAMING));
  return make("warn", "Partly working", `${downSentence(g, STREAMING)} ${up || "The rest is up."}`);
}

function requesting(g: Group): StatusAnswer {
  const make = (tone: StatusTone, word: string, text: string) => answer("requesting", "Requesting", tone, word, text);
  if (g.down.length === 0) return make("ok", "Working", "Ask for anything you like.");
  const text = downSentence(g, "part of the request system");
  return g.up.length === 0 ? make("bad", "Not working right now", text) : make("warn", "Partly working", text);
}

function titles(g: Group, diskLow: boolean): StatusAnswer {
  const make = (tone: StatusTone, word: string, text: string) => answer("titles", "New titles", tone, word, text);
  if (g.down.length === 0 && !diskLow) return make("ok", "Working", "Downloads are arriving normally.");
  const why = [
    g.down.length > 0 ? downSentence(g, "part of the download system") : "",
    diskLow ? "The server is nearly out of space." : "",
  ].filter(Boolean);
  return make("warn", "Delayed", `${why.join(" ")} Your requests are saved.`);
}

function speed(busy: boolean): StatusAnswer {
  return busy
    ? answer("speed", "Speed", "warn", "Busy", "The server is busy, so playback may stutter.")
    : answer("speed", "Speed", "ok", "Good", "The server isn't busy.");
}

type Summary = Pick<SimpleStatus, "chip" | "headline" | "detail" | "link">;
const chip = (tone: StatusTone, text: string, short: string) => ({ tone, text, short });

/** The most important problem: watching, then requesting, new titles, speed. */
function summary(answers: StatusAnswer[], stream: Group): Summary {
  const by = Object.fromEntries(answers.map((a) => [a.key, a])) as Partial<Record<StatusAnswer["key"], StatusAnswer>>;
  const wrong = (a: StatusAnswer | undefined): a is StatusAnswer => a !== undefined && a.tone !== "ok";
  const watchable = by.watching?.tone === "ok";

  if (wrong(by.watching)) {
    if (stream.up.length === 0) {
      return {
        chip: chip("bad", "Watching is down", "Down"),
        headline: "Watching isn't working right now",
        detail: by.requesting?.tone === "ok" ? "You can still ask for new titles." : "Please try again later.",
      };
    }
    const down = subject(stream.down, STREAMING);
    const other = stream.up.find((s) => s.visible);
    return {
      chip: chip("warn", `${stream.down.length === 1 && stream.down[0].visible ? stream.down[0].name : "Watching"} is partly down`, "Partly"),
      headline: `${down.text} ${down.plural ? "aren't" : "isn't"} working right now`,
      detail: other
        ? `${other.name} still works, so you can keep watching there.`
        : "The rest still works, so you can keep watching.",
      link: other && { label: `Open ${other.name}`, href: `/s/${other.id}` },
    };
  }
  if (wrong(by.requesting)) {
    return {
      chip: chip(by.requesting.tone, "Requests are down", "Down"),
      headline: by.requesting.tone === "bad" ? "Requests aren't working right now" : "Some requests aren't working right now",
      detail: watchable ? "You can watch as usual." : "Please try again later.",
    };
  }
  if (wrong(by.titles)) {
    return {
      chip: chip("warn", "New titles delayed", "Delayed"),
      headline: watchable ? "You can watch as usual" : "New titles are delayed",
      detail: watchable ? "New titles may take longer to arrive." : "Your requests are saved.",
    };
  }
  if (wrong(by.speed)) {
    return { chip: chip("warn", "Server is busy", "Busy"), headline: "The server is busy", detail: "Playback may stutter." };
  }
  return { chip: chip("ok", "Everything works", "All good"), headline: "Everything works", detail: "There's nothing to report." };
}

/**
 * During planned maintenance nothing raises an alarm: what would is a planned break, in the answers,
 * the chip and the headline. The browser adds "until 22:00": only it knows the person's time zone.
 */
function planned(answers: StatusAnswer[], stream: Group): Summary & Pick<SimpleStatus, "answers"> {
  const watching = answers.find((a) => a.key === "watching");
  const other = watching?.tone !== "ok" ? stream.up.find((s) => s.visible) : undefined;
  return {
    chip: chip("planned", "Planned break", "Break"),
    headline: "Planned break",
    detail:
      watching?.tone === "ok" ? "You can watch as usual."
      : other ? `${other.name} still works, so you can keep watching there.`
      : "Please try again later.",
    link: other && { label: `Open ${other.name}`, href: `/s/${other.id}` },
    answers: answers.map((a) => (a.tone === "ok" ? a : answer(a.key, a.title, "planned", "Planned break", ""))),
  };
}

/** A question without a monitored service behind it is left out; with none monitored we can't check. */
export function answerQuestions({ services, diskLow, busy, maintenanceUntil, checkedAt }: StatusInput): SimpleStatus {
  const monitored = services.filter((s) => s.checks.length > 0);
  if (monitored.length === 0) return cantCheck(checkedAt);

  const stream = group(monitored.filter((s) => s.cat === "stream"));
  const request = group(monitored.filter((s) => s.cat === "request"));
  const fetch = group(monitored.filter((s) => s.fetches));
  const answers = [
    stream.all.length > 0 ? watching(stream) : null,
    request.all.length > 0 ? requesting(request) : null,
    fetch.all.length > 0 ? titles(fetch, diskLow) : null,
    busy === null ? null : speed(busy),
  ].filter((a) => a !== null);
  if (answers.length === 0) return cantCheck(checkedAt);

  if (!maintenanceUntil || answers.every((a) => a.tone === "ok")) return { ...summary(answers, stream), answers, checkedAt };
  return { ...planned(answers, stream), plannedUntil: maintenanceUntil, checkedAt };
}
