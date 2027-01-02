"use client";
// ============================================================
// AERIE — what can be done with the selected titles
// The bar, the two questions it asks and what came of it. Sticky
// at the bottom of the list, so on a phone above the bottom bar.
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { bulkUpdate } from "@/app/(portal)/library/actions";
import { Icon } from "@/components/primitives";
import { ModalShell } from "@/components/modals/ModalShell";
import { entryKey } from "@/components/library/useLibrary";
import type { Selection } from "@/components/library/useSelection";
import { usePortal } from "@/components/portal/PortalProvider";
import type { AddOptions } from "@/lib/media/addTypes";
import { MAX_BULK, SEARCH_CONFIRM_ABOVE, type BulkChange } from "@/lib/media/bulkTypes";
import type { LibraryEntry, LibraryKind } from "@/lib/media/libraryTypes";
import { BusyButton } from "@/components/BusyButton";
import { Loading, Skeleton } from "@/components/Skeleton";
import "@/styles/placeholders.css";

const idOf = (e: LibraryEntry) => (e.kind === "movie" ? e.tmdbId! : e.tvdbId!);
const MIXED = "Change the quality of movies or series, not both at once.";

interface Result {
  lines: string[];
  failed: boolean;
}

interface Profiles {
  kind: LibraryKind;
  choices?: AddOptions["profiles"];
  failed?: boolean;
}

export function SelectionBar({ selection, shown, onChanged }: { selection: Selection; shown: LibraryEntry[]; onChanged: () => void }) {
  const { on, picked, drop, stop, selectShown } = selection;
  const { modalOpen, paletteOpen } = usePortal();
  const viewerUrl = useViewerUrl();
  // The change being made.
  const [doing, setDoing] = useState<BulkChange["action"] | null>(null);
  const running = doing !== null;
  const [result, setResult] = useState<Result>();
  const [confirming, setConfirming] = useState(false);
  const [profiles, setProfiles] = useState<Profiles>();
  const [profileId, setProfileId] = useState<number>();
  const asking = useRef(0);

  useEffect(() => {
    if (!on || modalOpen || paletteOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      // A field's own Escape, e.g. clearing the search, stays its own.
      if (e.key !== "Escape" || e.defaultPrevented || tag === "INPUT" || tag === "SELECT") return;
      stop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, modalOpen, paletteOpen, stop]);

  const entries = [...picked.values()];
  const movies = entries.filter((e) => e.kind === "movie");
  const series = entries.filter((e) => e.kind === "series");
  const visible = new Set(shown.map(entryKey));
  const hidden = [...picked.keys()].filter((k) => !visible.has(k)).length;
  const mixed = movies.length > 0 && series.length > 0;
  const tooMany = entries.length > MAX_BULK;
  const unable = running || entries.length === 0 || tooMany;
  const titles = `${entries.length} ${entries.length === 1 ? "title" : "titles"}`;
  const unseen = hidden ? `, ${hidden} not shown here` : "";

  const run = async (change: BulkChange) => {
    if (unable) return;
    setDoing(change.action);
    setResult(undefined);
    try {
      const sent = { movies: movies.map(idOf), series: series.map(idOf), change };
      const answer = await bulkUpdate(sent);
      if (!answer.ok) {
        if (answer.confirm) setConfirming(true);
        else setResult({ lines: [answer.message], failed: true });
        return;
      }
      const left = new Set([...answer.undone.movies.map((id) => `movie:${id}`), ...answer.undone.series.map((id) => `series:${id}`)]);
      setResult({ lines: answer.lines, failed: left.size > 0 });
      // What was done is unselected; what wasn't stays, to try again.
      if (left.size === 0) stop();
      else drop(entries.map(entryKey).filter((k) => !left.has(k)));
      onChanged();
    } catch {
      setResult({ lines: ["Aerie didn't answer, so it's unknown whether anything changed."], failed: true });
      onChanged();
    } finally {
      setDoing(null);
    }
  };

  const search = () => {
    if (entries.length > SEARCH_CONFIRM_ABOVE) setConfirming(true);
    else void run({ action: "search" });
  };

  const askProfile = async () => {
    if (unable || mixed) return;
    const kind: LibraryKind = movies.length ? "movie" : "series";
    const asked = ++asking.current;
    setProfileId(undefined);
    setProfiles({ kind });
    try {
      const res = await fetch(viewerUrl(`/api/media/add-options?kind=${kind}`), { cache: "no-store" });
      const body = res.ok ? ((await res.json()) as AddOptions) : null;
      if (!body?.profiles?.length) throw new Error("unreadable");
      if (asked !== asking.current) return;
      setProfiles({ kind, choices: body.profiles });
      setProfileId(body.profileId ?? body.profiles[0].id);
    } catch {
      if (asked === asking.current) setProfiles({ kind, failed: true });
    }
  };
  const closeProfiles = () => {
    asking.current++;
    setProfiles(undefined);
  };

  if (!on && !result) return null;
  return (
    <div className="aerie-lib-select">
      {result && (
        <div className="aerie-lib-result" data-failed={result.failed || undefined} role={result.failed ? "alert" : "status"}>
          <div>
            {result.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <button type="button" className="aerie-lib-dismiss" aria-label="Dismiss" onClick={() => setResult(undefined)}>
            <Icon name="close" size={20} />
          </button>
        </div>
      )}
      {on && (
        <div className="aerie-lib-actions" role="group" aria-label="Selected titles">
          <p role="status">
            <strong>{entries.length} selected</strong>
            {hidden > 0 && <span> ({hidden} not shown here)</span>}
          </p>
          <button type="button" className="btn btn-secondary" data-offline-ok onClick={selectShown}>
            Select all shown
          </button>
          <BusyButton className="btn btn-secondary" data-changes busy={doing === "monitor"} busyText="Changing" disabled={unable} onClick={() => void run({ action: "monitor" })}>
            Look for better versions
          </BusyButton>
          <BusyButton className="btn btn-secondary" data-changes busy={doing === "unmonitor"} busyText="Changing" disabled={unable} onClick={() => void run({ action: "unmonitor" })}>
            Stop looking
          </BusyButton>
          <BusyButton className="btn btn-secondary" data-changes busy={doing === "profile"} busyText="Changing" disabled={unable || mixed} aria-describedby={mixed ? "aerie-lib-mixed" : undefined} onClick={() => void askProfile()}>
            Change quality profile
          </BusyButton>
          <BusyButton className="btn btn-primary" data-changes busy={doing === "search"} busyText="Searching" disabled={unable} onClick={search}>
            Search
          </BusyButton>
          <button type="button" className="btn btn-secondary" data-offline-ok onClick={stop}>
            Done
          </button>
          {mixed && (
            <p id="aerie-lib-mixed" className="aerie-lib-hint">
              {MIXED}
            </p>
          )}
          {tooMany && <p className="aerie-lib-hint">At most {MAX_BULK} titles can be changed at once.</p>}
          {running && (
            <p className="aerie-lib-hint" role="status">
              Working…
            </p>
          )}
        </div>
      )}

      <ModalShell
        open={on && confirming}
        onClose={() => setConfirming(false)}
        title={`Search for ${titles}?`}
        sub={`A search this big can use up your indexers' limits${unseen}.`}
        width={440}
        sheet
      >
        <div className="aerie-lib-ask">
          <button type="button" className="btn btn-secondary" data-offline-ok onClick={() => setConfirming(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-changes
            onClick={() => {
              setConfirming(false);
              void run({ action: "search", confirmed: true });
            }}
          >
            Search {titles}
          </button>
        </div>
      </ModalShell>

      <ModalShell
        open={on && profiles !== undefined}
        onClose={closeProfiles}
        title="Change quality profile"
        sub={`For ${titles}${unseen}.`}
        width={440}
        sheet
      >
        <div className="aerie-lib-ask">
          {profiles?.failed && <p role="alert">The quality profiles can’t be read right now.</p>}
          {profiles && !profiles.failed && !profiles.choices && (
            <Loading label="Loading the quality profiles…">
              {/* The height of the named list to come, so the dialog keeps its own. */}
              <div className="ph-field">
                <Skeleton w={100} h={14} radius={6} />
                <Skeleton w="100%" h={44} radius={10} />
              </div>
            </Loading>
          )}
          {profiles?.choices && (
            <label>
              Quality profile
              <select value={profileId} onChange={(e) => setProfileId(Number(e.target.value))}>
                {profiles.choices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" className="btn btn-secondary" data-offline-ok onClick={closeProfiles}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-changes
            disabled={profileId === undefined}
            onClick={() => {
              closeProfiles();
              void run({ action: "profile", profileId: profileId! });
            }}
          >
            Apply
          </button>
        </div>
      </ModalShell>
    </div>
  );
}
