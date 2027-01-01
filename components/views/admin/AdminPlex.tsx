"use client";
// ============================================================
// AERIE — Plex's Maintenance tab: its libraries, cleaning up and
// the tasks it runs by itself. Loads on demand (its own server
// action) rather than via the snapshot poll. Actions are
// fire-and-forget: the toast says "started", then the tab re-reads.
// ============================================================
import React, { useCallback, useEffect, useState, useTransition } from "react";
import {
  getPlexPanelData,
  scanSectionAction,
  analyzeSectionAction,
  emptyTrashAction,
  cleanBundlesAction,
  optimizeDbAction,
  runButlerTaskAction,
  type PlexPanelData,
  type PlexActionResult,
} from "@/app/(portal)/admin/plex-actions";
import { ModalShell } from "@/components/modals/ModalShell";
import { howOften, lastScan, libraryKind } from "@/lib/admin/plexText";
import { PlexLibraryMenu } from "./PlexLibraryMenu";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/admin-plex.css";
import { PILL, RowPlaceholders } from "@/components/Placeholders";

/** Plex sends no word when a scan ends, so ask again while one runs. */
export const SCAN_POLL_MS = 10_000;

const UNREADABLE = "Couldn’t ask Plex. Reload the page to try again.";

/** What asks before it runs: emptying one library's trash, or all of it. */
interface Asking {
  title: string;
  label: string;
  /** the button that asked */
  key: string;
  run: () => Promise<PlexActionResult>;
}

export function AdminPlex({ flash, isMobile }: { flash: (msg: string, tone: "ok" | "failed") => void; isMobile: boolean }) {
  const [data, setData] = useState<PlexPanelData | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  // The button that was pressed.
  const [doing, setDoing] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const stopAsking = useCallback(() => setAsking(null), []);

  const read = useCallback(async () => {
    try {
      setData(await getPlexPanelData());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    start(read);
  }, [read]);

  // So "2 minutes ago" keeps counting while the tab stays open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(tick);
  }, []);

  const scanning = data?.sections.some((s) => s.refreshing) ?? false;
  useEffect(() => {
    if (!scanning) return;
    const timer = setInterval(() => {
      if (!document.hidden) void read();
    }, SCAN_POLL_MS);
    return () => clearInterval(timer);
  }, [scanning, read]);

  const act = (key: string, run: () => Promise<PlexActionResult>) => {
    setDoing(key);
    start(async () => {
      try {
        const result = await run();
        flash(result.message, result.ok ? "ok" : "failed");
      } catch {
        flash("That didn’t reach Aerie. Try again.", "failed");
        return;
      }
      await read();
    });
  };

  if (data === null) {
    return failed ? <p className="plex-note">{UNREADABLE}</p> : <RowPlaceholders label="Asking Plex…" tail={PILL} />;
  }
  if (!data.hasToken) return <p className="plex-note">Plex is turned off or has no key. Check its settings.</p>;

  const keyOf = (label: string, name?: string) => (name ? `${label}: ${name}` : label);
  const button = (label: string, run: () => void, name?: string) => (
    <BusyButton data-changes className="btn btn-secondary" aria-label={name && keyOf(label, name)} busy={pending && doing === keyOf(label, name)} disabled={pending} onClick={run}>
      {label}
    </BusyButton>
  );

  return (
    <div className="plex" data-phone={isMobile || undefined}>
      {(data.error || failed) && <p className="plex-error" role="alert">{data.error ?? UNREADABLE}</p>}

      <section>
        <h2>Libraries</h2>
        {data.sections.length === 0 ? (
          !data.error && <p className="plex-note">No libraries found.</p>
        ) : (
          <>
            {!isMobile && (
              <div className="plex-columns plex-library-columns" aria-hidden="true">
                <span>Library</span>
                <span>Last scan</span>
              </div>
            )}
            <ul className="plex-list">
              {data.sections.map((s) => {
                const scanned = s.refreshing ? "Scanning now" : lastScan(s.scannedAt, now);
                const others = [
                  { label: "Refresh details", run: () => act(keyOf("Refresh details", s.title), () => scanSectionAction(s.id, true)) },
                  { label: "Analyze", run: () => act(keyOf("Analyze", s.title), () => analyzeSectionAction(s.id)) },
                  { label: "Empty trash", run: () => setAsking({ title: `Empty the trash of ${s.title}?`, label: "Empty trash", key: keyOf("Empty trash", s.title), run: () => emptyTrashAction(s.id) }) },
                ];
                return (
                  <li key={s.id} className="plex-library">
                    <div className="plex-name">
                      <strong>{s.title}</strong>
                      {!isMobile && <span>{libraryKind(s.type)}</span>}
                      {isMobile && <span data-scanning={s.refreshing || undefined}>{scanned}</span>}
                    </div>
                    {!isMobile && <span className="plex-scanned" data-scanning={s.refreshing || undefined}>{scanned}</span>}
                    <div className="plex-actions">
                      {button("Scan", () => act(keyOf("Scan", s.title), () => scanSectionAction(s.id)), s.title)}
                      {isMobile ? (
                        <PlexLibraryMenu library={s.title} disabled={pending} busy={pending && others.some((o) => doing === keyOf(o.label, s.title))} actions={others} />
                      ) : (
                        others.map((o) => <React.Fragment key={o.label}>{button(o.label, o.run, s.title)}</React.Fragment>)
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section>
        <h2>Clean up</h2>
        <p className="plex-sub">These run in the background and can take a while.</p>
        <div className="plex-actions plex-clean">
          {button("Clean bundles", () => act("Clean bundles", cleanBundlesAction))}
          {button(isMobile ? "Optimize" : "Optimize the database", () => act(isMobile ? "Optimize" : "Optimize the database", optimizeDbAction))}
          {button("Empty all trash", () => setAsking({ title: "Empty the trash of every library?", label: "Empty all trash", key: "Empty all trash", run: () => emptyTrashAction() }))}
        </div>
      </section>

      <section>
        <h2>Plex does these by itself</h2>
        <p className="plex-sub">At night, as often as shown. Plex doesn’t say when it last did.</p>
        {data.tasks.length === 0 ? (
          !data.error && <p className="plex-note">Plex reported no scheduled tasks. Some of them need Plex Pass.</p>
        ) : (
          <>
            {!isMobile && (
              <div className="plex-columns plex-task-columns" aria-hidden="true">
                <span>Task</span>
                <span>How often</span>
              </div>
            )}
            <ul className="plex-list">
              {data.tasks.map((t) => (
                <li key={t.name} className="plex-task">
                  <div className="plex-name">
                    <strong>{t.title}</strong>
                    {isMobile && <span>{howOften(t.interval, t.enabled)}</span>}
                  </div>
                  {!isMobile && <span className="plex-often" data-off={!t.enabled || undefined}>{howOften(t.interval, t.enabled)}</span>}
                  <div className="plex-actions">{button("Run now", () => act(keyOf("Run now", t.title), () => runButlerTaskAction(t.name)), t.title)}</div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Always there, so it knows which button to give the focus back to. */}
      <ModalShell
        open={asking !== null}
        onClose={stopAsking}
        accent="var(--error)"
        icon="delete"
        title={asking?.title ?? ""}
        width={440}
        footer={(
          <>
            <button type="button" onClick={stopAsking} className="btn btn-secondary btn-sm" style={{ marginLeft: "auto" }}>Cancel</button>
            <button
              type="button"
              data-changes
              className="btn btn-danger btn-sm"
              onClick={() => {
                if (asking) act(asking.key, asking.run);
                stopAsking();
              }}
            >
              {asking?.label}
            </button>
          </>
        )}
      >
        <p className="plex-ask">
          Titles whose files Plex can’t find right now, for example because a disk is offline, are removed from Plex.
        </p>
      </ModalShell>
    </div>
  );
}
