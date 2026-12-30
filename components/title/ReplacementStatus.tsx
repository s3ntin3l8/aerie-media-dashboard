"use client";
// ============================================================
// AERIE — a title's replaced files, on its page
// Running ones, what needs a person, and "Keep this version".
// Only with `library` write; nothing where none was replaced.
// ============================================================
import React, { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/primitives";
import { usePortal } from "@/components/portal/PortalProvider";
import { partOf, ReplacementActions } from "@/components/replacements/ReplacementActions";
import { useTitlePage } from "@/components/title/TitleContext";
import { atLeast } from "@/lib/auth/sections";
import { fmtBytes } from "@/lib/format";
import type { ReplacementList, ReplacementView } from "@/lib/media/replacementTypes";
import type { TitleDetail } from "@/lib/media/titleTypes";
import "@/styles/replacements.css";

const POLL_MS = 10_000;

const running = (item: ReplacementView) => item.state === "downloading" || item.state === "importing";

const STATE: Record<ReplacementView["state"], { text: string; icon: string }> = {
  downloading: { text: "Downloading the new file", icon: "download" },
  importing: { text: "Importing the new file", icon: "sync" },
  done: { text: "Replaced", icon: "check_circle" },
  failed: { text: "Not replaced", icon: "cancel" },
  attention: { text: "Needs a look", icon: "warning" },
};

/** The same states where the old version is on its way back. */
const BACK: Partial<Record<ReplacementView["state"], string>> = {
  importing: "Bringing back the old version",
  done: "Old version brought back",
  failed: "Not brought back",
};

const stateText = (item: ReplacementView) => (item.source === "restore" && BACK[item.state]) || STATE[item.state].text;

const OLD_FILE = {
  bin: "The old file is in the recycle bin.",
  gone: "The old file is gone.",
  unknown: "It couldn’t be checked whether the old file is in a recycle bin.",
};

export function ReplacementStatus({ title }: { title: TitleDetail }) {
  const { levels } = usePortal();
  const { refresh } = useTitlePage();
  const id = title.kind === "movie" ? title.tmdbId : title.tvdbId;
  const url = id && title.library && atLeast(levels, "library", "write") ? `/api/library/replacements?kind=${title.kind}&id=${id}` : null;
  const [read, setRead] = useState<{ url: string; items: ReplacementView[] } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wasRunning = false;
    const load = async () => {
      let again = wasRunning;
      // A hidden tab only waits.
      if (!document.hidden) {
        try {
          const res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
          if (res.ok) {
            const { items = [] } = (await res.json()) as Partial<ReplacementList>;
            setRead({ url, items });
            again = items.some(running);
            // The file on the page changed with it.
            if (wasRunning && !again) refresh();
            wasRunning = again;
          }
        } catch {
          // Offline, or the page was left: keep what is shown.
        }
      }
      if (again && !ctrl.signal.aborted) timer = setTimeout(load, POLL_MS);
    };
    void load();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [url, attempt, refresh]);

  const changed = useCallback(() => {
    setAttempt((n) => n + 1);
    refresh();
  }, [refresh]);

  const items = read && read.url === url ? read.items : [];
  if (items.length === 0) return null;
  return (
    <section className="title-section repl" aria-labelledby="repl-title">
      <h2 id="repl-title">Replaced file</h2>
      <ul>
        {items.map((item) => (
          <li key={item.id} className="repl-item" data-state={item.state}>
            <div className="repl-head">
              <Icon name={STATE[item.state].icon} size={20} />
              <strong>{[partOf(item), stateText(item)].filter(Boolean).join(": ")}</strong>
              {item.keep && <span className="repl-keep"><Icon name="lock" size={14} /> Keep this version</span>}
            </div>
            <dl>
              <div>
                <dt>Before</dt>
                <dd>{[item.oldText, fmtBytes(item.oldSizeBytes)].filter(Boolean).join(", ")}</dd>
              </div>
              <div>
                <dt>{item.state === "done" ? "Now" : "New"}</dt>
                <dd>{[item.newText, fmtBytes(item.newSizeBytes)].filter(Boolean).join(", ")}</dd>
              </div>
            </dl>
            {item.reason && <p className="repl-reason" role={item.state === "attention" ? "alert" : undefined}>{item.reason}</p>}
            {item.oldFile && <p className="repl-old">{OLD_FILE[item.oldFile]}</p>}
            <ReplacementActions item={item} onChanged={changed} />
          </li>
        ))}
      </ul>
    </section>
  );
}
