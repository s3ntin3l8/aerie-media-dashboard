// The words of the Downloads page (client-safe).
import { sourceFromAlias } from "@/lib/sourceAlias";
import type { DownloadItem } from "@/lib/media/downloadTypes";

const WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const word = (n: number) => WORDS[n] ?? String(n);

export function headline(items: DownloadItem[]): string {
  const stuck = items.filter((i) => i.state === "attention").length;
  if (stuck === 1) return "One download is stuck.";
  if (stuck > 1) return `${word(stuck)} downloads are stuck.`;
  if (items.length === 1) return "One title is on its way.";
  if (items.length > 1) return `${word(items.length)} titles are on their way.`;
  return "Nothing is downloading.";
}

/** Also for a hidden service, which arrives as "s5" or "s6". */
export const isMovie = (serviceId: string): boolean => sourceFromAlias(serviceId) === "radarr";

/** First match wins. `%` stands for "movie" or "episode". */
const PLAIN: [RegExp, string][] = [
  [/needs a look by an admin/i, "It needs a look from an admin."],
  [/not an? (custom format )?upgrade|already (exists|imported)/i, "It’s downloaded, but the copy already here is at least as good."],
  [/unable to (parse|identify)|unknown (series|movie)|was unexpected|title mismatch|matched to \w+ by id|manual(ly)? import/i, "It’s downloaded, but it isn’t clear which % it is."],
  [/stalled|no (connections|peers|seeds?)/i, "Nobody is sharing it at the moment, so it has stopped."],
  [/no files found|no video files|sample/i, "It finished, but there’s nothing in it to add."],
  [/(not enough|no|insufficient)( free| disk)? space|disk (is )?full/i, "There isn’t enough room to save it."],
  [/permission|access .*denied/i, "It can’t be saved because of a file permission."],
  [/password|encrypted/i, "The files are locked with a password."],
  [/fail|damaged|corrupt|repair|unpack|missing articles/i, "The download failed."],
];

export function plainProblem({ problem, serviceId }: Pick<DownloadItem, "problem" | "serviceId">): string {
  const text = PLAIN.find(([pattern]) => pattern.test(problem ?? ""))?.[1] ?? "Something went wrong with this download.";
  return text.replaceAll("%", isMovie(serviceId) ? "movie" : "episode");
}

export function timeLeft(sec: number): string {
  if (sec < 60) return "Under a minute left";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min left`;
  const hours = Math.floor(min / 60);
  if (hours >= 48) return `${Math.round(hours / 24)} days left`;
  return min % 60 ? `${hours} h ${min % 60} min left` : `${hours} h left`;
}

/** What stands beside the percentage. */
export function progressText({ state, etaSec }: Pick<DownloadItem, "state" | "etaSec">): string {
  if (state === "paused") return "Paused";
  if (state === "queued" || state === "delayed") return "Waiting to start";
  if (state === "importing") return "Adding to the library";
  return etaSec ? timeLeft(etaSec) : "Downloading";
}

/** "WEBDL-2160p" is "4K" where room is short. */
export function shortQuality(quality: string): string {
  const res = /(\d{3,4})p/.exec(quality)?.[1];
  return res === "2160" ? "4K" : res ? `${res}p` : quality;
}

export const fmtSpeed = (bytesPerSec: number): string => `${(bytesPerSec / 1_048_576).toFixed(1)} MB/s`;
