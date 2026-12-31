// ============================================================
// AERIE — releases in plain words, and how the list is ordered (client-safe)
// ============================================================
import { listed } from "@/lib/format";
import type { TitleEpisode } from "@/lib/media/episodeTypes";
import type { Release } from "@/lib/media/releaseTypes";
import type { TitleFile } from "@/lib/media/titleTypes";

/** Where the picture comes from; the first that matches wins. */
const SOURCES: [RegExp, string][] = [
  [/remux/i, "Blu-ray Remux"],
  [/web[ ._-]?rip/i, "WEBRip"],
  [/web[ ._-]?dl|\bweb\b/i, "WEB-DL"],
  [/blu[ ._-]?ray|\bbd[ ._-]?rip\b|\bbr[ ._-]?rip\b/i, "Blu-ray"],
  [/hdtv/i, "HDTV"],
  [/dvd/i, "DVD"],
  [/\b(cam|hdcam|camrip)\b/i, "Cinema recording"],
  [/\b(ts|telesync|hdts)\b/i, "Telesync"],
];

export const source = (text: string) => SOURCES.find(([re]) => re.test(text))?.[1];

function resolution(text: string): string | undefined {
  if (/2160p|\b4k\b|\buhd\b/i.test(text)) return "4K";
  return /\b(1080|720|576|480)p/i.exec(text)?.[0].toLowerCase();
}

/** "WEBDL-2160p" → "4K WEB-DL". */
export function qualityText(name: string | undefined): string | undefined {
  if (!name || name === "Unknown") return undefined;
  const spoken = name.replace(/-/g, " ");
  const words = [resolution(spoken), source(name) ?? source(spoken)].filter(Boolean);
  return words.join(" ") || name;
}

function picture(text: string): string | undefined {
  const dv = /dolby[ ._-]?vision|\bdv\b|\bdovi\b/i.test(text);
  if (dv) return "Dolby Vision";
  if (/hdr10(\+|plus|p\b)/i.test(text)) return "HDR10+";
  if (/hdr10/i.test(text)) return "HDR10";
  return /\bhdr\b/i.test(text) ? "HDR" : undefined;
}

/** A sound format, from a release's name or a file's "EAC3 Atmos 5.1". */
export function soundText(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const atmos = /atmos/i.test(text) ? " Atmos" : "";
  if (/true[ ._-]?hd/i.test(text)) return `Dolby TrueHD${atmos}`;
  if (/dd\+|ddp|e[ ._-]?ac[ ._-]?3|digital[ ._-]?plus/i.test(text)) return `Dolby Digital+${atmos}`;
  if (/dts[ ._-]?x\b/i.test(text)) return "DTS:X";
  if (/dts[ ._-]?hd[ ._-]?ma/i.test(text)) return "DTS-HD MA";
  if (/dts[ ._-]?hd/i.test(text)) return "DTS-HD";
  if (/\bdts\b/i.test(text)) return "DTS";
  if (/dd[ ._-]?[257]\.[01]|\bac[ ._-]?3\b/i.test(text)) return "Dolby Digital";
  if (/\bflac\b/i.test(text)) return "FLAC";
  if (/\baac/i.test(text)) return "AAC";
  return atmos ? "Dolby Atmos" : undefined;
}

/** A file's sound with its channels: "Dolby Digital+ Atmos 5.1". */
export function fileSound(sound: string | undefined): string | undefined {
  if (!sound) return undefined;
  const channels = /\d\.\d$/.exec(sound)?.[0];
  const name = soundText(sound);
  return name ? [name, channels].filter(Boolean).join(" ") : sound;
}

/** "English, German and Italian"; nothing when unknown, and English alone goes without saying. */
export function spokenText(languages: string[]): string | undefined {
  const known = languages.filter((l) => l !== "Unknown");
  if (known.length === 0 || (known.length === 1 && known[0] === "English")) return undefined;
  return listed(known);
}

/** e.g. "4K WEB-DL, Dolby Vision, Dolby Digital+ Atmos"; English alone goes without saying. */
export function plainRelease(r: Pick<Release, "title" | "quality" | "customFormats" | "languages">): string {
  const all = [r.title, ...r.customFormats].join(" ");
  const what = qualityText(r.quality) ?? [resolution(all), source(all)].filter(Boolean).join(" ");
  return [what || "Unknown quality", picture(all), soundText(all), spokenText(r.languages)].filter(Boolean).join(", ");
}

export function ageText(minutes: number): string {
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} old`;
  if (minutes < 1) return "less than a minute old";
  if (minutes < 60) return say(minutes, "minute");
  if (minutes < 48 * 60) return say(Math.floor(minutes / 60), "hour");
  const days = Math.floor(minutes / (24 * 60));
  if (days < 60) return say(days, "day");
  return days < 730 ? say(Math.floor(days / 30), "month") : say(Math.floor(days / 365), "year");
}

export const scoreText = (score: number) => (score > 0 ? `+${score}` : score < 0 ? `−${-score}` : "0");

export type SortKey = "score" | "size" | "seeders" | "age";
export interface Sort {
  key: SortKey;
  /** true: smallest, fewest or newest first. */
  up: boolean;
}

const VALUE: Record<SortKey, (r: Release) => number | undefined> = {
  score: (r) => r.customFormatScore,
  size: (r) => r.size,
  seeders: (r) => r.seeders,
  age: (r) => r.ageMinutes,
};

/** Without a choice: accepted first, then the order of Radarr or Sonarr. Usenet has no seeders and goes last. */
export function sortReleases(list: Release[], sort: Sort | null): Release[] {
  return [...list].sort((a, b) => {
    if (!sort) return Number(a.rejected) - Number(b.rejected) || a.index - b.index;
    const x = VALUE[sort.key](a);
    const y = VALUE[sort.key](b);
    if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined) || a.index - b.index;
    return (sort.up ? x - y : y - x) || a.index - b.index;
  });
}

export type Shown = "all" | "accepted" | "rejected";

export const inGroup = (r: Release, shown: Shown) => shown === "all" || r.rejected === (shown === "rejected");

/** Every word of the filter, in the plain words, the name or the indexer. */
export function matches(r: Release, filter: string): boolean {
  const text = `${plainRelease(r)} ${r.title} ${r.indexer}`.toLowerCase();
  return filter.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** What is here now, to compare a release with. */
export interface CurrentFile {
  quality?: string;
  sizeBytes?: number;
  sound?: string;
  /** "SDR", "Dolby Vision", …; missing when it wasn't read. */
  picture?: string;
  languages?: string[];
  score?: number;
  /** e.g. "6 of 10 episodes" for a season. */
  of?: string;
}

export function currentOf(file: TitleFile): CurrentFile {
  return {
    quality: file.quality,
    picture: file.dynamicRange,
    sizeBytes: file.sizeBytes,
    sound: file.sound,
    languages: file.audioLanguages,
    score: file.score,
  };
}

/** A season has many files: the total size, and only what all of them share. */
export function seasonFile(episodes: TitleEpisode[]): CurrentFile | undefined {
  const files = episodes.flatMap((e) => (e.file ? [e.file] : []));
  if (files.length === 0) return undefined;
  const shared = <T>(pick: (f: TitleFile) => T) => (files.every((f) => pick(f) === pick(files[0])) ? pick(files[0]) : undefined);
  return {
    quality: shared((f) => f.quality),
    picture: shared((f) => f.dynamicRange),
    sound: shared((f) => f.sound),
    languages: files[0].audioLanguages.filter((l) => files.every((f) => f.audioLanguages.includes(l))),
    score: shared((f) => f.score),
    sizeBytes: files.reduce((n, f) => n + (f.sizeBytes ?? 0), 0) || undefined,
    of: `${files.length} of ${episodes.length} episodes`,
  };
}
