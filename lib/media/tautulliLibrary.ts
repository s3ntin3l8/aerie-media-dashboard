// ============================================================
// AERIE — Tautulli's own list of what a library holds (server-only)
// Read in pages and shared by "Surprise me" and the watch history,
// which keep it for different times.
// ============================================================
import "server-only";
import { cached } from "@/lib/integrations/clients/cache";
import { tautulliCommand } from "@/lib/integrations/clients/surprise";

export const LIST_PAGE = 1000;

export interface TautulliSection {
  section_id?: string | number;
  section_type?: string;
  count?: string | number;
}

export interface TautulliListRow {
  rating_key?: string | number;
  title?: string;
  year?: string | number;
  /** seconds since 1970; empty when it was never played */
  last_played?: string | number | null;
}

export const tautulliSections = (ttlMs: number) =>
  cached("surprise:tautulli:sections", ttlMs, () => tautulliCommand<TautulliSection[]>("get_libraries"));

/** One page of a section, newest first; `total` is how many the section holds, when Tautulli says. */
export function tautulliListPage(sectionId: string | number, page: number, ttlMs: number) {
  return cached(`surprise:tautulli:list:${sectionId}:${page}`, ttlMs, async () => {
    const data = await tautulliCommand<{ recordsFiltered?: number; data?: TautulliListRow[] }>("get_library_media_info", {
      section_id: sectionId,
      start: page * LIST_PAGE,
      length: LIST_PAGE,
      order_column: "added_at",
      order_dir: "desc",
    });
    return { rows: data.data ?? [], total: data.recordsFiltered };
  });
}
