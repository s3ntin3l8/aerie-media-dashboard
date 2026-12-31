// ============================================================
// AERIE — a file, or a release, as the same facts (client-safe, pure)
// Real files are judged by their mediaInfo, releases by their name and
// what Radarr or Sonarr recognised in it. Where the two disagree, or
// something isn't said, the more doubtful reading counts: better to
// refuse a good release than to lose something with a bad one.
// Audio languages are the exception: they only warn.
// ============================================================
import type { FileFacts, Known, LanguageWarning, ObjectSound, ReplacementCheck } from "./fileFactTypes";
import type { Release } from "./releaseTypes";
import { soundText, source } from "./releaseText";
import { fmtBytes } from "@/lib/format";

const GiB = 1024 ** 3;
/** A replacement saves at least this much, or SMALLER_BY of the current size, whichever is less. */
const SAVE_BYTES = 10 * GiB;
const SMALLER_BY = 0.3;
/** bit/s, average of the whole file */
const MIN_4K_BITRATE = 15_000_000;
const MIN_SEEDERS = 5;

/** What Radarr and Sonarr say of a file (`movieFile`, `episodeFile`). */
export interface MediaFile {
  size?: number;
  mediaInfo?: {
    resolution?: string;
    videoDynamicRange?: string;
    videoDynamicRangeType?: string;
    audioCodec?: string;
    audioLanguages?: string;
    audioStreamCount?: number;
    runTime?: string;
  };
}

/** The file, or the files of a season, that a release would replace. */
export interface CurrentFiles extends FileFacts {
  /** Of all files together. */
  runtimeSeconds: Known<number>;
  /** False when the details of a file can't be read: then nothing is allowed. */
  readable: boolean;
}

export type ReleaseInput = Pick<Release, "title" | "quality" | "customFormats" | "languages" | "size" | "protocol" | "seeders">;

// ── Languages ───────────────────────────────────────────────

const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "code" });

/** "eng/ger" → ["English", "German"]; anything that isn't a code stays as it is. */
export function languagesOf(list: string | undefined): string[] {
  const names = (list ?? "")
    .split("/")
    .map((s) => s.trim())
    .filter((s) => s && s !== "und")
    .map((s) => (/^[a-z]{2,3}$/.test(s) ? (languageNames.of(s) ?? s) : s));
  return [...new Set(names)];
}

/** "Spanish (Latino)" and "Norwegian Bokmål" as mediaInfo would call them. */
const sameLanguage = (name: string) => name.replace(/\s*\(.*\)$/, "").replace(/^(Norwegian).*/i, "$1").replace(/^Flemish$/i, "Dutch").toLowerCase();

const NAMED_LANGUAGES: [string, string][] = [
  ["english|eng", "English"],
  ["german|ger|deu", "German"],
  ["french|truefrench|vff|vfq|vfi|vf2", "French"],
  ["italian|ita", "Italian"],
  ["spanish|castellano|latino", "Spanish"],
  ["japanese|jpn", "Japanese"],
  ["korean|kor", "Korean"],
  ["chinese|mandarin", "Chinese"],
  ["cantonese", "Cantonese"],
  ["dutch|flemish", "Dutch"],
  ["danish", "Danish"],
  ["swedish", "Swedish"],
  ["norwegian", "Norwegian"],
  ["finnish", "Finnish"],
  ["polish", "Polish"],
  ["russian|rus", "Russian"],
  ["portuguese", "Portuguese"],
  ["czech", "Czech"],
  ["hungarian", "Hungarian"],
  ["turkish", "Turkish"],
  ["hindi", "Hindi"],
  ["tamil", "Tamil"],
  ["telugu", "Telugu"],
  ["thai", "Thai"],
];

const word = (words: string) => new RegExp(`(?<![a-z])(?:${words})(?![a-z])`, "i");

/** The languages a release has: those named and recognised; "unknown" when neither says one. */
function releaseLanguages(tags: string, recognised: string[]): Known<string[]> {
  // "German.SUBBED" and "Eng.Subs" are about subtitles.
  const spoken = tags.replace(/(?<![a-z])[a-z]*[ ._-]?sub(s|bed|titles?|french)?(?![a-z])/gi, " ");
  const named = NAMED_LANGUAGES.filter(([words]) => word(words).test(spoken)).map(([, name]) => name);
  const known = recognised.filter((l) => !/^(unknown|original|any)$/i.test(l));
  // "MULTi", "DUAL" and "German.DL" don't list everything they have.
  const more = word("multi|dual").test(spoken) || (named.includes("German") && /(?<!web[ ._-]?)(?<![a-z])dl(?![a-z])/i.test(spoken));
  if (known.length === 0) return named.length > 0 ? named : "unknown";
  if (named.length === 0 || more) return known;
  const says = new Set(named.map(sameLanguage));
  return known.filter((l) => says.has(sameLanguage(l)));
}

/**
 * Radarr writes "und" for a track without a language. Sonarr leaves it out of the list, so only
 * the number of tracks tells. The list isn't distinct: "eng/eng" are two tracks.
 */
function hasUnlabelled(list: string | undefined, tracks: number | undefined): boolean {
  const entries = list?.trim() ? list.split("/").map((s) => s.trim()) : [];
  const labelled = entries.filter((s) => s && s !== "und").length;
  return labelled < Math.max(entries.length, tracks ?? 0);
}

export const listed = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** The languages of `current` that `next` doesn't have. */
export function missingLanguages(current: string[], next: string[]): string[] {
  const has = new Set(next.map(sameLanguage));
  return current.filter((l) => !has.has(sameLanguage(l)));
}

export function languageWarning(current: FileFacts, next: FileFacts): LanguageWarning | undefined {
  const lost = current.audioLanguages !== "unknown" && next.audioLanguages !== "unknown" ? missingLanguages(current.audioLanguages, next.audioLanguages) : [];
  const warning: LanguageWarning = {
    lost,
    ...(next.audioLanguages === "unknown" ? { releaseUnknown: true as const } : {}),
    ...(current.audioLanguages === "unknown" || current.unlabelledAudio ? { currentUnlabelled: true as const } : {}),
  };
  return lost.length > 0 || warning.releaseUnknown || warning.currentUnlabelled ? warning : undefined;
}

/** A warning in words, one sentence each. */
export function languageTexts({ lost, releaseUnknown, currentUnlabelled }: LanguageWarning): string[] {
  return [
    ...(lost.length > 0 ? [`Would lose ${listed(lost)}`] : []),
    ...(releaseUnknown ? ["The release names no language"] : []),
    ...(currentUnlabelled ? ["Not all current sound has a language, so it can’t be fully compared"] : []),
  ];
}

// ── A release's name ────────────────────────────────────────

/** What follows the title, so that "The Italian Job" isn't taken for Italian sound. */
function tagsOf(name: string): string {
  const text = name.replace(/_/g, ".");
  const resolution = /(?<![a-z0-9])(2160p|1080[pi]|720p|576p|480p|4k|uhd)(?![a-z0-9])/i.exec(text)?.index;
  const years = [...text.matchAll(/(?<=[ ._([-])(19|20)\d\d(?=[ ._)\]-]|$)/g)].map((m) => m.index);
  const year = years.filter((i) => i < (resolution ?? Infinity)).at(-1);
  const season = /(?<![a-z0-9])s\d{1,2}(e\d{1,3})*(?![a-z0-9])/i.exec(text)?.index;
  const cut = Math.max(year ?? -1, season ?? -1);
  return text.slice(cut >= 0 ? cut : (resolution ?? 0));
}

const HEIGHTS = ["2160p", "1080p", "1080i", "720p", "576p", "480p"];

function namedResolution(text: string): string | undefined {
  const exact = /(?<![a-z0-9])(2160p|1080[pi]|720p|576p|480p)(?![a-z0-9])/i.exec(text)?.[1];
  // "UHD.BluRay.1080p" is a 1080p encode of a 4K disc.
  if (exact) return exact.toLowerCase();
  return word("4k|uhd").test(text) ? "2160p" : undefined;
}

function releaseResolution(tags: string, quality: string): Known<string> {
  const said = [namedResolution(tags), namedResolution(quality)].filter((r) => r !== undefined);
  // When they disagree, the lower one.
  return said.sort((a, b) => HEIGHTS.indexOf(b) - HEIGHTS.indexOf(a))[0] ?? "unknown";
}

/** A 4K Blu-ray, by everything that names a source. Every one of them has an HDR10 picture. */
function isUhdBluray(resolution: Known<string>, tags: string, quality: string): boolean {
  if (resolution !== "2160p") return false;
  const sources = [tags, quality].map((text) => (/br[ ._-]?disk/i.test(text) ? "Blu-ray" : source(text))).filter((s) => s !== undefined);
  const other = [tags, quality].some((text) => word("web([ ._-]?(dl|rip))?|webdl|webrip|hdtv").test(text));
  return !other && sources.length > 0 && sources.every((s) => s.startsWith("Blu-ray"));
}

/** A custom format such as "x265 (no HDR/DV)" says what a release doesn't have. */
const negated = (format: string) => /\b(no|not|without|missing)\b|w\/o/i.test(format);

const DOLBY_VISION = /dolby[ ._-]?vision|(?<![a-z])(dv|dovi)(?=hdr|(?![a-z]))/i;
const HDR = /(?<![a-z])(dv)?hdr(10)?(\+|plus|p)?(?![a-z])/i;
/** Says there is no HDR10 picture to fall back on. "DV (WEBDL)" is an old name for that. */
const NO_HDR10 = /(?<![a-z])(sdr|hlg)(?![a-z])|(dv|dovi|vision)[ ._-]?(profile[ ._-]?|p)5(?![0-9])|\bprofile[ ._-]?5(?![0-9])|^dv \(webdl\)$/i;

function releasePicture(tags: string, formats: string[], resolution: Known<string>, quality: string) {
  const texts = [tags, ...formats.filter((f) => !negated(f) && !/generated/i.test(f))];
  const dolbyVision: Known<boolean> = texts.some((t) => DOLBY_VISION.test(t)) ? true : "unknown";
  const without =
    [tags, ...formats].some((t) => NO_HDR10.test(t)) ||
    /(no|without|w\/o)[ ._-]?hdr/i.test(tags) ||
    formats.some((f) => negated(f) && /hdr/i.test(f));
  const hdr10: Known<boolean> = without
    ? false
    : texts.some((t) => HDR.test(t)) || isUhdBluray(resolution, tags, quality)
      ? true
      : "unknown";
  return { dolbyVision, hdr10 };
}

const OBJECT = /atmos|dts[ ._:-]?x(?![a-z0-9])/i;

function releaseSound(tags: string, formats: string[]): { objectSound: Known<ObjectSound>; sound: Known<string> } {
  const named = soundText(tags);
  const recognised = formats.filter((f) => !negated(f)).flatMap((f) => soundText(f) ?? []);
  const nameHas = OBJECT.test(tags);
  const formatHas = recognised.some((s) => OBJECT.test(s));
  // The name says a sound without Atmos, what was recognised says Atmos: then it isn't taken for granted.
  if (!nameHas && formatHas && named) return { objectSound: "none", sound: named };
  if (!nameHas && !formatHas) {
    const sound = named ?? recognised[0];
    return sound ? { objectSound: "none", sound } : { objectSound: "unknown", sound: "unknown" };
  }
  const all = [...(named ? [named] : []), ...recognised].filter((s) => OBJECT.test(s));
  const lossless = all.some((s) => /TrueHD|DTS:X/.test(s)) && !all.some((s) => s.startsWith("Dolby Digital"));
  return { objectSound: lossless ? "lossless" : "lossy", sound: all[0] ?? "Dolby Atmos" };
}

const bitrateOf = (bytes: number, seconds: Known<number>): Known<number> =>
  seconds !== "unknown" && seconds > 0 && bytes > 0 ? (bytes * 8) / seconds : "unknown";

/** `runtimeSeconds` is that of the current file or files: a release has no runtime of its own. */
export function releaseFacts(release: ReleaseInput, runtimeSeconds: Known<number>): FileFacts {
  const tags = tagsOf(release.title);
  const resolution = releaseResolution(tags, release.quality);
  return {
    resolution,
    ...releasePicture(tags, release.customFormats, resolution, release.quality),
    ...releaseSound(tags, release.customFormats),
    audioLanguages: releaseLanguages(tags, release.languages),
    sizeBytes: release.size,
    bitrate: bitrateOf(release.size, runtimeSeconds),
  };
}

// ── Files ───────────────────────────────────────────────────

/** From "3840x1600": a cropped picture still counts by its width. */
function fileResolution(text: string | undefined): Known<string> {
  const [width, height] = (text ?? "").split("x").map(Number);
  if (!width || !height) return "unknown";
  if (width >= 3200 || height >= 1700) return "2160p";
  if (width >= 1700 || height >= 900) return "1080p";
  if (width >= 1100 || height >= 650) return "720p";
  return height >= 540 ? "576p" : "480p";
}

/** "2:01:33" or "45:10" */
function seconds(runTime: string | undefined): Known<number> {
  if (!runTime || !/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(runTime)) return "unknown";
  const total = runTime.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  return total > 0 ? total : "unknown";
}

function filePicture(info: NonNullable<MediaFile["mediaInfo"]>): { dolbyVision: boolean; hdr10: Known<boolean> } {
  const type = info.videoDynamicRangeType ?? "";
  const dolbyVision = /\bDV\b|dolby/i.test(type);
  if (/HDR10/i.test(type)) return { dolbyVision, hdr10: true };
  // HDR that isn't said which.
  if (!dolbyVision && (/\bPQ\b/i.test(type) || (!type && info.videoDynamicRange))) return { dolbyVision, hdr10: "unknown" };
  return { dolbyVision, hdr10: false };
}

function fileSoundFacts(codec: string | undefined): { objectSound: Known<ObjectSound>; sound: Known<string> } {
  if (!codec) return { objectSound: "unknown", sound: "unknown" };
  const sound = soundText(codec) ?? codec;
  if (!OBJECT.test(codec)) return { objectSound: "none", sound };
  return { objectSound: /TrueHD|DTS:X/.test(sound) ? "lossless" : "lossy", sound };
}

function oneFile(file: MediaFile): CurrentFiles {
  const info = file.mediaInfo;
  const size = file.size ?? 0;
  if (!info) {
    return {
      resolution: "unknown",
      dolbyVision: "unknown",
      hdr10: "unknown",
      objectSound: "unknown",
      sound: "unknown",
      audioLanguages: "unknown",
      sizeBytes: size,
      bitrate: "unknown",
      runtimeSeconds: "unknown",
      readable: false,
    };
  }
  const runtimeSeconds = seconds(info.runTime);
  const languages = languagesOf(info.audioLanguages);
  return {
    resolution: fileResolution(info.resolution),
    ...filePicture(info),
    ...fileSoundFacts(info.audioCodec),
    audioLanguages: languages.length > 0 ? languages : "unknown",
    ...(hasUnlabelled(info.audioLanguages, info.audioStreamCount) ? { unlabelledAudio: true as const } : {}),
    sizeBytes: size,
    bitrate: bitrateOf(size, runtimeSeconds),
    runtimeSeconds,
    readable: true,
  };
}

/** The same for all, else "unknown". */
const shared = <T>(values: T[]): T | "unknown" => (values.every((v) => v === values[0]) ? values[0] : "unknown");

/** True when any has it, false when none does, else "unknown". */
const any = (values: Known<boolean>[]): Known<boolean> => (values.includes(true) ? true : shared(values));

/**
 * Several files as one: whatever any of them has counts. Files of different resolutions have none
 * that could be kept. The bitrate needs runtimes, so it stays "unknown" for more than one.
 */
export function mergeFacts(all: FileFacts[]): FileFacts {
  if (all.length === 1) return all[0];
  const objects = all.map((f) => f.objectSound);
  const objectSound = (["lossless", "lossy"] as const).find((o) => objects.includes(o)) ?? shared(objects);
  const languages = [...new Set(all.flatMap((f) => (f.audioLanguages === "unknown" ? [] : f.audioLanguages)))];
  // A file without any label among labelled ones is such a track too.
  const unlabelled = all.some((f) => f.unlabelledAudio || f.audioLanguages === "unknown");
  return {
    resolution: shared(all.map((f) => f.resolution)),
    dolbyVision: any(all.map((f) => f.dolbyVision)),
    hdr10: any(all.map((f) => f.hdr10)),
    objectSound,
    sound: all.find((f) => f.objectSound === objectSound && objectSound !== "none")?.sound ?? shared(all.map((f) => f.sound)),
    audioLanguages: languages.length > 0 ? languages : "unknown",
    ...(unlabelled ? { unlabelledAudio: true as const } : {}),
    sizeBytes: all.reduce((sum, f) => sum + f.sizeBytes, 0),
    bitrate: "unknown",
  };
}

/**
 * One file, or all current files of a season together: a release has to keep whatever any of them
 * has.
 */
export function currentFacts(files: MediaFile[]): CurrentFiles {
  const all = files.map(oneFile);
  if (all.length === 1) return all[0];
  if (all.length === 0) return oneFile({});
  const merged = mergeFacts(all);
  const runtimeSeconds = all.reduce<Known<number>>(
    (sum, f) => (sum === "unknown" || f.runtimeSeconds === "unknown" ? "unknown" : sum + f.runtimeSeconds),
    0,
  );
  return { ...merged, bitrate: bitrateOf(merged.sizeBytes, runtimeSeconds), runtimeSeconds, readable: all.every((f) => f.readable) };
}

// ── The check ───────────────────────────────────────────────

const spoken = (resolution: string) => (resolution === "2160p" ? "4K" : resolution);

/** Something that has to stay and wouldn't, or didn't. */
export interface Loss {
  /** Said of a release before it is grabbed. */
  release: string;
  /** Said of the file that came. */
  file: string;
}

/** What must stay: resolution, picture and object sound. Languages only warn (`languageWarning`). */
export function lossesOf(current: FileFacts, next: FileFacts): Loss[] {
  const losses: Loss[] = [];
  const lose = (release: string, file: string) => losses.push({ release, file });

  if (current.resolution === "unknown") lose("The current resolution can't be read, or differs between files", "The old resolution isn't known, so it can't be compared");
  else if (next.resolution === "unknown") lose("Doesn't say its resolution", "The resolution of the new file can't be read");
  else if (next.resolution !== current.resolution) {
    lose(`It's ${spoken(next.resolution)}, not ${spoken(current.resolution)}`, `The new file is ${spoken(next.resolution)}, not ${spoken(current.resolution)}`);
  }

  if (current.dolbyVision !== false && next.dolbyVision !== true) lose("Would lose Dolby Vision", "The new file has no Dolby Vision");
  if (next.dolbyVision === true && next.hdr10 !== true) {
    lose("Dolby Vision without HDR10 for screens that can't show it", "The new file's Dolby Vision has no HDR10 for screens that can't show it");
  } else if (current.hdr10 !== false && next.hdr10 !== true) lose("Would lose HDR", "The new file has no HDR");

  if (current.objectSound === "unknown") lose("The current sound can't be read", "The old sound isn't known, so it can't be compared");
  else if (current.objectSound !== "none" && next.objectSound !== "lossless" && next.objectSound !== "lossy") {
    const name = current.sound === "DTS:X" ? "DTS:X" : "Atmos";
    lose(`Would lose ${name}`, `The new file has no ${name}`);
  }

  return losses;
}

export function checkReplacement(current: CurrentFiles, release: ReleaseInput): ReplacementCheck {
  if (!current.readable) return { allowed: false, reasons: ["The details of the current file can't be read"], warnings: [] };
  const next = releaseFacts(release, current.runtimeSeconds);
  const losses = lossesOf(current, next);
  const reasons = losses.map((l) => l.release);
  const languages = languageWarning(current, next);
  const warnings = languages ? languageTexts(languages) : [];

  const enough = Math.min(SAVE_BYTES, current.sizeBytes * SMALLER_BY);
  if (current.sizeBytes <= 0 || next.sizeBytes <= 0) reasons.push("The size isn't known");
  else if (current.sizeBytes - next.sizeBytes < enough) reasons.push(`Saves too little: it has to save ${fmtBytes(enough)}`);

  if (current.resolution === "2160p" || next.resolution === "2160p") {
    if (next.bitrate === "unknown") reasons.push("The quality of the picture can't be worked out");
    else if (next.bitrate < MIN_4K_BITRATE) reasons.push("Under 15 Mbit/s on average, too little for 4K");
  }

  if (release.protocol !== "usenet" && !((release.seeders ?? 0) >= MIN_SEEDERS)) reasons.push(`Fewer than ${MIN_SEEDERS} seeders`);

  return { allowed: reasons.length === 0, reasons, warnings, ...(languages ? { languages } : {}) };
}
