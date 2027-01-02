// ============================================================
// AERIE — what the library keeps while a title is open
// In memory only: the loaded titles, how far the list was scrolled
// and its address, so that coming back shows the same place.
// ============================================================
import type { CollectionList } from "@/lib/media/collectionTypes";
import type { LibraryData } from "@/components/library/useLibrary";

interface Left {
  /** Who and what the list was for. */
  key: string;
  data: LibraryData;
  scrollTop: number;
  /** The film series as they were shown, when the list was them. */
  collections?: { key: string; data: CollectionList };
}

let left: Left | null = null;
let href = "/library";

/** Called when a title is opened from the list. */
export function leaveLibrary(at: Left, address: string): void {
  left = at;
  href = address;
}

/** The place to come back to, when it was left for this very list. */
export const placeFor = (key: string): Left | null => (left?.key === key ? left : null);

/** The collections of the place that was left. */
export const leftCollections = (): Left["collections"] | undefined => left?.collections;

/** Once shown again, it is not restored a second time. */
export function forgetPlace(): void {
  left = null;
}

/** Where a title page's "Back" leads: the list as it was left. */
export const libraryHref = (): string => href;

export function resetLibraryMemory(): void {
  left = null;
  href = "/library";
}
