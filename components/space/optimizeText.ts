// Words and order for "Optimize files" (pure).
import type { CheckedRelease } from "@/lib/media/checkedReleaseTypes";
import type { FileFacts } from "@/lib/media/fileFactTypes";
import type { LargePage, LeftOut } from "@/lib/media/largeTypes";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import { qualityText, spokenText } from "@/lib/media/releaseText";
import type { Release } from "@/lib/media/releaseTypes";

/** "4K Blu-ray, Dolby Vision, Dolby TrueHD Atmos"; what wasn't read is left out. */
export function fileText(facts: FileFacts, quality?: string): string {
  const resolution = facts.resolution === "unknown" ? undefined : facts.resolution === "2160p" ? "4K" : facts.resolution;
  const picture = facts.dolbyVision === true ? "Dolby Vision" : facts.hdr10 === true ? "HDR10" : undefined;
  return [
    qualityText(quality) ?? resolution,
    picture,
    // Already a name for people: reading it again would drop "Digital+".
    facts.sound === "unknown" ? undefined : facts.sound,
    facts.audioLanguages === "unknown" ? undefined : spokenText(facts.audioLanguages),
  ]
    .filter(Boolean)
    .join(", ");
}

export const scoreNumber = (score: number) => score.toLocaleString("en-US");

export interface Choice {
  release: Release;
  check: CheckedRelease;
}

/**
 * The allowed ones, the preselected one first: the highest score; on equal scores one that gains
 * Dolby Vision or Atmos, then the smaller one. The others follow in the same order.
 */
export function orderChoices(releases: Release[], checks: CheckedRelease[]): { allowed: Choice[]; refused: Choice[] } {
  const byIndex = new Map(releases.map((r) => [r.index, r]));
  const all = checks
    .flatMap((check) => {
      const release = byIndex.get(check.index);
      return release ? [{ release, check }] : [];
    })
    .sort(
      (a, b) =>
        b.release.customFormatScore - a.release.customFormatScore ||
        b.check.gains.length - a.check.gains.length ||
        a.release.size - b.release.size ||
        a.release.index - b.release.index,
    );
  return { allowed: all.filter((c) => c.check.allowed), refused: all.filter((c) => !c.check.allowed) };
}

export interface Compared {
  /** Desktop's column. */
  label?: string;
  /** Phone's line. */
  line: string;
  lower: boolean;
}

export function compareScore(score: number, highest: number, now: number | undefined): Compared {
  const top = score === highest;
  const lower = now !== undefined && score < now;
  const than = now === undefined ? undefined : score < now ? "lower than now" : score > now ? "higher than now" : "the same as now";
  const column = lower ? "Lower score than now" : than && (score > now! ? "Higher score than now" : "Same score as now");
  return {
    label: top ? (lower ? "Highest score, lower than now" : "Highest score") : column,
    line: [`Score ${scoreNumber(score)}`, top ? (lower ? "the highest, lower than now" : "the highest") : than].filter(Boolean).join(", "),
    lower,
  };
}

const NOUN: Record<LibraryKind, [string, string]> = { movie: ["movie", "movies"], series: ["series", "series"] };
const LEFT_OUT: Record<LeftOut, string> = { playing: "being watched", downloading: "downloading", reported: "reported as broken" };
const UNREAD: Record<LeftOut, string> = { playing: "what is being watched", downloading: "what is downloading", reported: "what was reported as broken" };

const listed = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** What the list doesn't show, and what couldn't be checked; nothing to say: an empty array. */
export function listNotes(page: Pick<LargePage, "kind" | "leftOut" | "unread">): string[] {
  const out = (Object.keys(LEFT_OUT) as LeftOut[]).filter((k) => page.leftOut[k] > 0);
  const total = out.reduce((sum, k) => sum + page.leftOut[k], 0);
  const [one, many] = NOUN[page.kind];
  const notes: string[] = [];
  if (total > 0) {
    notes.push(
      `${total} large ${total === 1 ? `${one} isn’t` : `${many} aren’t`} listed: ${listed(out.map((k) => `${page.leftOut[k]} ${LEFT_OUT[k]}`))}.`,
    );
  }
  if (page.unread.length > 0) notes.push(`Aerie couldn’t read ${listed(page.unread.map((k) => UNREAD[k]))}, so such titles may be listed.`);
  return notes;
}
