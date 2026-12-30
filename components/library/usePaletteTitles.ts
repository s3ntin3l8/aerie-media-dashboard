"use client";
// The library's titles that match what is typed in the command palette.
import { useEffect, useState } from "react";
import type { LibraryEntry } from "@/lib/media/libraryTypes";

export const PALETTE_DELAY_MS = 250;
const MOST = 5;

export function usePaletteTitles(q: string, enabled: boolean): LibraryEntry[] {
  const text = q.trim().slice(0, 200);
  const wanted = enabled && text.length >= 2 ? text : "";
  const [found, setFound] = useState<{ q: string; items: LibraryEntry[] }>({ q: "", items: [] });

  useEffect(() => {
    if (!wanted) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/library?q=${encodeURIComponent(wanted)}&pageSize=${MOST}`, { cache: "no-store", signal: ctrl.signal });
        const body = res.ok ? ((await res.json()) as { items?: LibraryEntry[] }) : null;
        if (!ctrl.signal.aborted) setFound({ q: wanted, items: body?.items ?? [] });
      } catch {
        // The palette still offers pages and services.
      }
    }, PALETTE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [wanted]);

  // Only what was found for the words that are still there.
  return wanted && found.q === wanted ? found.items : [];
}
