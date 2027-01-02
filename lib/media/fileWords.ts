// ============================================================
// AERIE — a file's picture and sound in a few words (client-safe)
// ============================================================
import { sharpness } from "@/lib/media/titleText";
import type { TitleFile } from "@/lib/media/titleTypes";

/** Atmos and DTS:X say more than the channels; the codec's name is left out. */
function soundWords(sound: string | undefined): string | undefined {
  if (!sound) return undefined;
  if (/atmos/i.test(sound)) return "Atmos";
  if (/dts[-: ]?x\b/i.test(sound)) return "DTS:X";
  return /\b\d\.\d$/.exec(sound)?.[0];
}

/** "4K, Dolby Vision, Atmos", "1080p, 5.1"; undefined when nothing is known. */
export function fileWords(file: Pick<TitleFile, "resolution" | "dynamicRange" | "sound"> | undefined): string | undefined {
  if (!file) return undefined;
  const range = file.dynamicRange === "SDR" ? undefined : file.dynamicRange;
  return [sharpness(file.resolution), range, soundWords(file.sound)].filter(Boolean).join(", ") || undefined;
}

const lines = (s: string): number => (s === "4K" ? 2160 : Number.parseInt(s, 10));

/**
 * The words for many files, from `sharpness()` of each: "4K", "mostly 4K" (more than half)
 * or "4K and 1080p". Unknown ones don't count.
 */
export function seasonSharpness(values: (string | undefined)[]): string | undefined {
  const count = new Map<string, number>();
  for (const v of values) if (v) count.set(v, (count.get(v) ?? 0) + 1);
  const found = [...count.keys()].sort((a, b) => lines(b) - lines(a));
  if (found.length <= 1) return found[0];
  const known = [...count.values()].reduce((n, c) => n + c, 0);
  const most = found.find((v) => count.get(v)! * 2 > known);
  if (most) return `mostly ${most}`;
  return `${found.slice(0, -1).join(", ")} and ${found[found.length - 1]}`;
}
