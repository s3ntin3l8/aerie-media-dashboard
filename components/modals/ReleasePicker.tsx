"use client";
// ============================================================
// AERIE — choose a release by hand
// Knows nothing of the page it is opened from: it takes the target,
// its name, what is here now and the function that grabs.
// ============================================================
import React, { useMemo, useRef, useState } from "react";
import { Icon } from "@/components/primitives";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { ModalShell } from "@/components/modals/ModalShell";
import { ReleaseCards, ReleaseTable } from "@/components/modals/release/ReleaseList";
import { useReleaseSearch } from "@/components/modals/release/useReleaseSearch";
import { fmtBytes } from "@/lib/format";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import { fileSound, inGroup, matches, qualityText, scoreText, sortReleases, spokenText, type CurrentFile, type Shown, type Sort, type SortKey } from "@/lib/media/releaseText";
import { MAX_RELEASES, type GrabInput, type GrabResult, type Release } from "@/lib/media/releaseTypes";
import "@/styles/releases.css";
import { PILL, RowPlaceholders } from "@/components/Placeholders";

const PHONE_SORTS: { value: string; label: string; sort: Sort | null }[] = [
  { value: "best", label: "Best first", sort: null },
  { value: "score", label: "Highest score", sort: { key: "score", up: false } },
  { value: "low", label: "Lowest score", sort: { key: "score", up: true } },
  { value: "large", label: "Largest", sort: { key: "size", up: false } },
  { value: "small", label: "Smallest", sort: { key: "size", up: true } },
  { value: "seeders", label: "Most seeders", sort: { key: "seeders", up: false } },
  { value: "few", label: "Fewest seeders", sort: { key: "seeders", up: true } },
  { value: "new", label: "Newest", sort: { key: "age", up: true } },
  { value: "old", label: "Oldest", sort: { key: "age", up: false } },
];

const CHIPS: { value: Shown; label: string }[] = [
  { value: "all", label: "All" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
];

function currentText(c: CurrentFile): string {
  return [
    qualityText(c.quality),
    c.picture,
    c.sizeBytes ? fmtBytes(c.sizeBytes) : undefined,
    fileSound(c.sound),
    spokenText(c.languages ?? []),
    c.score === undefined ? undefined : `score ${scoreText(c.score)}`,
  ]
    .filter(Boolean)
    .join(", ");
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export interface ReleasePickerProps {
  target: MonitorTarget;
  /** What is being searched for, e.g. "Night Tram to Veldt, 2025". */
  title: string;
  current?: CurrentFile;
  /** Said at the top, e.g. why someone reported a problem. */
  note?: React.ReactNode;
  grab: (input: GrabInput) => Promise<GrabResult>;
  /** A release was handed to the download client. The dialog is closed by the caller. */
  onGrabbed: (release: Release) => void;
  onClose: () => void;
}

export function ReleasePicker({ target, title, current, note, grab, onGrabbed, onClose }: ReleasePickerProps) {
  const phone = useIsMobile();
  const [attempt, setAttempt] = useState(0);
  const { state, seconds, doneAt } = useReleaseSearch(target, attempt);
  const [filter, setFilter] = useState("");
  const [shown, setShown] = useState<Shown>("all");
  const [sort, setSort] = useState<Sort | null>(null);
  const [asking, setAsking] = useState<number | null>(null);
  const [grabbing, setGrabbing] = useState<number | null>(null);
  const [problem, setProblem] = useState<{ message: string; expired: boolean }>();
  const sending = useRef(false);

  const releases = useMemo(() => (state.status === "done" ? state.releases : []), [state]);
  const found = useMemo(() => releases.filter((r) => matches(r, filter)), [releases, filter]);
  const list = useMemo(() => sortReleases(found.filter((r) => inGroup(r, shown)), sort), [found, shown, sort]);

  const again = () => {
    setProblem(undefined);
    setAsking(null);
    setAttempt((n) => n + 1);
  };

  // A grab can't be taken back, so the dialog stays until its answer is here.
  const close = () => {
    if (!sending.current) onClose();
  };

  const send = async (release: Release, force = release.rejected) => {
    if (sending.current || state.status !== "done") return;
    sending.current = true;
    setGrabbing(release.index);
    setProblem(undefined);
    const result = await grab({ searchId: state.searchId, index: release.index, ...(force ? { force: true } : {}) }).catch(
      (): GrabResult => ({ ok: false, message: "The release couldn't be grabbed. Please try again." }),
    );
    sending.current = false;
    setGrabbing(null);
    if (result.ok) return onGrabbed(release);
    if (result.rejected) return setAsking(release.index);
    setAsking(null);
    setProblem({ message: result.message, expired: result.searchAgain === true });
  };

  const onSort = (key: SortKey) => {
    // Newest first, else the largest; a second press turns it round, a third goes back.
    const first = key === "age";
    setSort((s) => (s?.key !== key ? { key, up: first } : s.up === first ? { key, up: !first } : null));
  };

  const rows = { asking, grabbing, onGrab: send, onAsk: setAsking, onConfirm: (r: Release) => send(r, true) };
  const expired = state.status === "expired" || problem?.expired === true;
  const indexers = new Set(releases.map((r) => r.indexer)).size;
  const age = doneAt === undefined ? undefined : <Since at={doneAt} />;

  return (
    <ModalShell open onClose={close} title="Choose a release" sub={title} width={1160} sheet>
      <div className="releases">
        {note && <div className="releases-note">{note}</div>}
        {current && (
          <p className="releases-current">
            <span>Here now{current.of ? ` (${current.of})` : ""}:</span> {currentText(current) || "a file of unknown quality"}
          </p>
        )}

        {state.status === "searching" && (
          <div className="releases-state">
            <Icon name="progress_activity" size={28} className="releases-spin" />
            <p role="status">Searching the indexers. This can take a minute.</p>
            <p className="releases-elapsed" aria-label={`${seconds} seconds so far`}>{clock(seconds)}</p>
          </div>
        )}

        {/* Said by the words above. */}
        {state.status === "searching" && <RowPlaceholders rows={4} tail={PILL} />}

        {state.status === "failed" && (
          <div className="releases-state">
            <Icon name="error" size={28} />
            <p role="alert">{state.message}</p>
            <button type="button" className="btn btn-tonal" data-offline-ok onClick={again}>
              <Icon name="refresh" size={16} /> Try again
            </button>
          </div>
        )}

        {expired && (
          <div className="releases-state">
            <Icon name="schedule" size={28} />
            <p role="alert">These results are too old to use.</p>
            <button type="button" className="btn btn-tonal" data-offline-ok onClick={again}>
              <Icon name="search" size={16} /> Search again
            </button>
          </div>
        )}

        {state.status === "done" && !expired && releases.length === 0 && (
          <div className="releases-state">
            <Icon name="search_off" size={28} />
            <p role="status">No releases were found.</p>
            <button type="button" className="btn btn-tonal" data-offline-ok onClick={again}>
              <Icon name="search" size={16} /> Search again
            </button>
          </div>
        )}

        {state.status === "done" && !expired && releases.length > 0 && (
          <>
            {releases.length === MAX_RELEASES && <p className="releases-note">Showing the first {MAX_RELEASES} releases. There may be more.</p>}
            {releases.every((r) => r.rejected) && <p className="releases-note">Every release was rejected. You can still take one anyway.</p>}
            {problem && (
              <p className="releases-problem" role="alert">
                <Icon name="error" size={16} /> {problem.message}
              </p>
            )}
            <div className="releases-tools">
              <div className="releases-chips" role="group" aria-label="Show">
                {CHIPS.map((c) => (
                  <button key={c.value} type="button" aria-pressed={shown === c.value} onClick={() => setShown(c.value)}>
                    {c.label} {found.filter((r) => inGroup(r, c.value)).length}
                  </button>
                ))}
              </div>
              <input type="search" className="input releases-filter" aria-label="Filter releases" placeholder="Filter releases" value={filter} onChange={(e) => setFilter(e.target.value)} />
              {phone && (
                <select
                  className="input releases-sort"
                  aria-label="Sort by"
                  value={PHONE_SORTS.find((s) => s.sort?.key === sort?.key && s.sort?.up === sort?.up)?.value ?? "best"}
                  onChange={(e) => setSort(PHONE_SORTS.find((s) => s.value === e.target.value)!.sort)}
                >
                  {PHONE_SORTS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {list.length === 0 ? (
              <p className="releases-empty" role="status">No release matches.</p>
            ) : phone ? (
              <ReleaseCards releases={list} {...rows} />
            ) : (
              <ReleaseTable releases={list} sort={sort} onSort={onSort} {...rows} />
            )}
            <div className="releases-foot">
              <p>
                From {indexers} {indexers === 1 ? "indexer" : "indexers"}
                {age}
              </p>
              <button type="button" className="btn btn-secondary" data-offline-ok disabled={grabbing !== null} onClick={again}>
                <Icon name="search" size={16} /> Search again
              </button>
            </div>
          </>
        )}
      </div>
    </ModalShell>
  );
}

/** ", 3 minutes ago", kept current. */
function Since({ at }: { at: number }) {
  const [now, setNow] = useState(at);
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const minutes = Math.floor((now - at) / 60_000);
  return <>, {minutes < 1 ? "a few seconds ago" : minutes === 1 ? "a minute ago" : `${minutes} minutes ago`}</>;
}
