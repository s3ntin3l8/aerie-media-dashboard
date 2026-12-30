// ============================================================
// AERIE — what a search result says (client-safe, pure)
// One clear answer per title: is it here, and if not, where is it.
// ============================================================
import { partialText } from "@/lib/discoverView";
import type { DiscoverItem, DiscoverState } from "@/lib/types";

/** Lower case, without accents or punctuation: what a search compares. */
export const plain = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Exact matches of the title first, then titles starting with the query; else the order given. */
export function rankByTitle<T extends { title: string }>(items: T[], query: string): T[] {
  const q = plain(query);
  if (!q) return items;
  const rank = (item: T) => {
    const title = plain(item.title);
    return title === q ? 0 : title.startsWith(q) ? 1 : 2;
  };
  return items
    .map((item) => ({ item, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank)
    .map((r) => r.item);
}

export type SearchAnswer =
  | { kind: "library" | "partial" | "waiting" | "absent"; text: string }
  | { kind: "way"; text: string; progress?: number };

/** `sent` is the state of a request made on this page a moment ago. */
export function searchAnswer(item: DiscoverItem, sent?: DiscoverState): SearchAnswer {
  if (item.state === "partial") return { kind: "partial", text: partialText(item) };
  const state = sent ?? item.state;
  switch (state) {
    case "available":
      return { kind: "library", text: item.quality ? `In the library in ${item.quality}` : "In the library" };
    case "pending":
      return { kind: "waiting", text: "Waiting for an OK" };
    case "approved":
    case "processing":
      return item.progress
        ? { kind: "way", text: `On its way, ${item.progress}%`, progress: item.progress }
        : { kind: "way", text: "On its way" };
    default:
      return { kind: "absent", text: "Not here yet" };
  }
}
