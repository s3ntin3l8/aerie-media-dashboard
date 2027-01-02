"use client";
// The library's titles that match what is typed in the search menu.
import { useEffect, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import type { LibraryEntry } from "@/lib/media/libraryTypes";

export const PALETTE_DELAY_MS = 250;
const MOST = 5;

const NONE = { q: "", items: [] as LibraryEntry[], viewerUrl: undefined as ((url: string) => string) | undefined };

/** `items` are the last answer's: they stay while a later search runs. `loading` is true until the first answer. */
export function usePaletteTitles(q: string, enabled: boolean): { items: LibraryEntry[]; loading: boolean } {
  const viewerUrl = useViewerUrl();
  const text = q.trim().slice(0, 200);
  const wanted = enabled && text.length >= 2 ? text : "";
  const [found, setFound] = useState(NONE);
  // Words too short to search forget the answer, so that it can't come back for other ones. So does a
  // switched preview: the menu lies outside the page that is then drawn anew.
  if (found !== NONE && (!wanted || found.viewerUrl !== viewerUrl)) setFound(NONE);

  useEffect(() => {
    if (!wanted) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(viewerUrl(`/api/library?q=${encodeURIComponent(wanted)}&pageSize=${MOST}`), { cache: "no-store", signal: ctrl.signal });
        const body = res.ok ? ((await res.json()) as { items?: LibraryEntry[] }) : null;
        if (!ctrl.signal.aborted) setFound({ q: wanted, items: body?.items ?? [], viewerUrl });
      } catch {
        // The menu still offers pages and apps.
        if (!ctrl.signal.aborted) setFound({ q: wanted, items: [], viewerUrl });
      }
    }, PALETTE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [wanted, viewerUrl]);

  return wanted ? { items: found.items, loading: found.q === "" } : { items: NONE.items, loading: false };
}
