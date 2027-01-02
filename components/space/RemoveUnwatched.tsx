"use client";
// ============================================================
// AERIE — confirm and run the removal of several titles. They are
// sent one at a time, so no request runs long and what has
// happened is always on screen. Closing while it runs only stops
// after the current title.
// ============================================================
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { removeUnwatched } from "@/app/(portal)/library/space/actions";
import { ModalShell } from "@/components/modals/ModalShell";
import { recycleBinText } from "@/lib/media/recycleBinText";
import { spaceText, titlesText } from "@/lib/media/spaceTypes";
import {
  FREED_LATER,
  titleKey,
  type Bins,
  type RemovalOutcome,
  type UnwatchedTitle,
} from "@/lib/media/unwatchedTypes";
import { reloadIfStale } from "@/lib/reloadIfStale";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/request-dialog.css";
import "@/styles/add-title.css";
import "@/styles/remove-title.css";

type Line = Pick<RemovalOutcome, "status" | "message"> | { status: "unsent"; message?: string };

const STATUS: Record<Line["status"], string> = {
  removed: "Removed",
  skipped: "Skipped",
  failed: "Failed",
  unsure: "Not certain",
  unsent: "Not sent",
};

const KIND = { movie: "Movies", series: "Series" } as const;

/** One sentence per service when the two differ. */
function binLines(titles: UnwatchedTitle[], bins: Bins): string[] {
  const kinds = (["movie", "series"] as const).filter((k) => titles.some((t) => t.kind === k));
  const texts = kinds.map((k) => recycleBinText(bins[k] ?? null));
  return new Set(texts).size === 1 ? [texts[0]] : kinds.map((k, i) => `${KIND[k]}: ${texts[i]}`);
}

export function RemoveUnwatched({ titles, onClose, onSent }: {
  titles: UnwatchedTitle[];
  onClose: () => void;
  /** after anything was sent; with the keys of what is certainly gone */
  onSent: (removed: ReadonlySet<string>) => void;
}) {
  const viewerUrl = useViewerUrl();
  const [bins, setBins] = useState<Bins | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [exclude, setExclude] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [lines, setLines] = useState<ReadonlyMap<string, Line>>(new Map());
  const [done, setDone] = useState(false);
  const [stopping, setStopping] = useState(false);
  // State arrives a render late: these act at once.
  const stop = useRef(false);
  const busy = useRef(false);
  const running = at !== null && !done;

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(viewerUrl("/api/library/unwatched/bins"), { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setBins((await res.json()) as Bins);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setBins("failed");
      });
    return () => ctrl.abort();
  }, [attempt, viewerUrl]);

  // Gone from the screen: nothing more is sent.
  useEffect(() => {
    stop.current = false;
    return () => {
      stop.current = true;
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const halt = () => {
    stop.current = true;
    setStopping(true);
  };

  const send = async () => {
    if (busy.current || !bins || bins === "failed") return;
    busy.current = true;
    const results = new Map<string, Line>();
    const note = (key: string, line: Line) => {
      results.set(key, line);
      setLines(new Map(results));
    };
    let why: string | undefined;
    for (const [i, t] of titles.entries()) {
      const key = titleKey(t);
      if (stop.current) {
        note(key, { status: "unsent", message: why });
        continue;
      }
      setAt(i);
      try {
        const r = await removeUnwatched({ titles: [{ kind: t.kind, externalId: t.externalId }], exclude, bins });
        if (!r.ok) {
          note(key, { status: "failed", message: r.message });
          stop.current = true;
        } else {
          note(key, r.results[0]);
          if (r.stopped) {
            stop.current = true;
            why = r.results[0].message;
          }
        }
      } catch (e) {
        reloadIfStale(e);
        note(key, { status: "unsure", message: "No answer came back. Check the library before trying again." });
        stop.current = true;
      }
    }
    setDone(true);
    onSent(new Set([...results].filter(([, l]) => l.status === "removed").map(([key]) => key)));
  };

  // While it runs, Escape, the scrim and the close button only stop it.
  const close = useCallback(() => {
    if (busy.current && !done) {
      stop.current = true;
      setStopping(true);
    } else onClose();
  }, [done, onClose]);

  const total = titles.reduce((n, t) => n + t.sizeBytes, 0);
  const ready = bins && bins !== "failed" ? bins : null;
  const removed = [...lines.values()].filter((l) => l.status === "removed").length;

  let footer: React.ReactNode = null;
  if (done) {
    footer = <button type="button" className="btn btn-primary btn-wide" onClick={onClose}>Done</button>;
  } else if (running) {
    footer = (
      <BusyButton className="btn btn-secondary btn-wide" data-offline-ok busy={stopping} busyText="Stopping after this one" onClick={halt}>
        Stop after this one
      </BusyButton>
    );
  } else if (bins === "failed") {
    footer = (
      <button type="button" className="btn btn-primary btn-wide" data-offline-ok onClick={() => {
        setBins(null);
        setAttempt((n) => n + 1);
      }}>Try again</button>
    );
  } else if (ready) {
    footer = (
      <button type="button" className="btn btn-wide remove-go" data-changes onClick={send}>
        Delete {titlesText(titles.length)}, {spaceText(total)}
      </button>
    );
  }

  return createPortal(
    <ModalShell open sheet onClose={close} width={560} title="Remove from library" footer={footer && <div className="reqd-foot">{footer}</div>}>
      <div className="reqd">
        {running && (
          <p className="reqd-note" role="status">
            Removing {(at ?? 0) + 1} of {titles.length}. Keep this page open: what isn’t sent yet stays.
          </p>
        )}
        {done && (
          <p className="reqd-note" role="status">
            <strong>Removed {removed} of {titlesText(titles.length)}.</strong>
            {removed > 0 && ` ${FREED_LATER}`}
          </p>
        )}
        <ul className="unw-confirm">
          {titles.map((t) => {
            const line = lines.get(titleKey(t));
            return (
              <li key={titleKey(t)}>
                <span>{[t.title, t.year && `(${t.year})`].filter(Boolean).join(" ")}</span>
                <strong>{spaceText(t.sizeBytes)}</strong>
                {line && (
                  <p data-status={line.status}>
                    {STATUS[line.status]}
                    {line.message && `. ${line.message}`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        {at === null && (
          <>
            <p className="unw-sum">
              {titlesText(titles.length)}, {spaceText(total)}
            </p>
            {bins === "failed" ? (
              <p className="reqd-note" role="alert">What happens to the files couldn’t be read right now, so nothing can be removed.</p>
            ) : !ready ? (
              <p className="reqd-note" role="status">Checking…</p>
            ) : (
              <>
                <p className="remove-warning" role="alert">{binLines(titles, ready).join(" ")}</p>
                <p className="reqd-note">{FREED_LATER}</p>
                <label className="add-check">
                  Stop import lists from adding them again
                  <input type="checkbox" role="switch" checked={exclude} onChange={(e) => setExclude(e.target.checked)} />
                </label>
              </>
            )}
          </>
        )}
      </div>
    </ModalShell>,
    document.body,
  );
}
