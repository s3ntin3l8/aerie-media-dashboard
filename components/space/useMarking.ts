"use client";
// ============================================================
// AERIE — marking titles as leaving soon, and taking them off.
// Titles are sent one at a time, so no request runs long.
// ============================================================
import { useRef, useState } from "react";
import { markLeaving, unmarkLeaving } from "@/app/(portal)/library/space/actions";
import { titleKey } from "@/lib/media/unwatchedTypes";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import { reloadIfStale } from "@/lib/reloadIfStale";

type Named = { kind: LibraryKind; externalId: number; title: string };

export function useMarking(onDone: (marked: ReadonlySet<string>) => void) {
  // "mark", or the title being taken off.
  const [doing, setDoing] = useState<string | null>(null);
  const busy = doing !== null;
  const [notes, setNotes] = useState<string[]>([]);
  // State arrives a render late: this stops a second tap at once.
  const running = useRef(false);

  const run = async (what: string, work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setDoing(what);
    setNotes([]);
    try {
      await work();
    } catch (e) {
      reloadIfStale(e);
      setNotes((n) => [...n, "No answer came back. Check the list before trying again."]);
    }
    running.current = false;
    setDoing(null);
  };

  const mark = (titles: Named[]) =>
    run("mark", async () => {
      const marked = new Set<string>();
      try {
        for (const [i, t] of titles.entries()) {
          setNotes((n) => [...n.filter((line) => !line.startsWith("Marking ")), `Marking ${i + 1} of ${titles.length}…`]);
          const r = await markLeaving([{ kind: t.kind, externalId: t.externalId }]);
          if (!r.ok) {
            setNotes([r.message]);
            break;
          }
          const [line] = r.results;
          if (line.status === "marked") marked.add(titleKey(t));
          else setNotes((n) => [...n, `${t.title}: not marked. ${line.message ?? ""}`.trim()]);
        }
      } finally {
        const count = marked.size;
        setNotes((n) => [...(count ? [`${count} ${count === 1 ? "title is" : "titles are"} marked as leaving soon.`] : []), ...n.filter((line) => !line.startsWith("Marking "))]);
        onDone(marked);
      }
    });

  const unmark = (t: Named) =>
    run(titleKey(t), async () => {
      const r = await unmarkLeaving({ kind: t.kind, externalId: t.externalId });
      setNotes([r.ok ? `${t.title} is no longer marked.` : r.message]);
      onDone(new Set());
    });

  return { mark, unmark, busy, doing, notes };
}
