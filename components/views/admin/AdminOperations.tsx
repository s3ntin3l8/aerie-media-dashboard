"use client";
// ============================================================
// AERIE — Admin · Activity
// What people changed in other services, a sentence each, grouped by day. The server filters,
// so the filters search every kept entry. Days and times are the viewer's own: the list is only
// read in the browser, so the server never renders them.
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { Avatar, Icon } from "@/components/primitives";
import { useSnapshot } from "@/components/portal/DataProvider";
import { ModalShell } from "@/components/modals/ModalShell";
import { getOperations } from "@/app/(portal)/admin/operations-actions";
import { actionObject, actionWords } from "@/lib/admin/actionWords";
import { DAY_MS, dayOf, formatDay, localToday } from "@/lib/days";
import type { OperationEntry, OperationPage } from "@/lib/admin/operations";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/request-dialog.css";
import "@/styles/activity.css";
import { RowPlaceholders } from "@/components/Placeholders";

interface Filters {
  failed: boolean;
  userId: string;
  serviceId: string;
}

const NONE: Filters = { failed: false, userId: "", serviceId: "" };

function dayName(day: number): string {
  const today = localToday();
  if (day === today) return "Today";
  if (day === today - DAY_MS) return "Yesterday";
  const year = new Date(day).getUTCFullYear() === new Date(today).getUTCFullYear() ? undefined : "numeric";
  return formatDay(day, { day: "numeric", month: "long", year });
}

const clock = (at: Date) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** Entries arrive newest first, so a day's entries are next to each other. */
function byDay(entries: OperationEntry[]): { day: number; entries: OperationEntry[] }[] {
  const days: { day: number; entries: OperationEntry[] }[] = [];
  for (const entry of entries) {
    const day = dayOf(new Date(entry.at).toISOString())!;
    const last = days.at(-1);
    if (last?.day === day) last.entries.push(entry);
    else days.push({ day, entries: [entry] });
  }
  return days;
}

export function AdminOperations({ isMobile }: { isMobile: boolean }) {
  const allServices = useSnapshot((s) => s.allServices);
  const users = useSnapshot((s) => s.users);
  const [filters, setFilters] = useState<Filters>(NONE);
  const [page, setPage] = useState<OperationPage | null>(null);
  /** Which filters `page` answers; anything else is still being read. */
  const [shown, setShown] = useState<Filters | null>(null);
  const [failed, setFailed] = useState(false);
  const [older, setOlder] = useState<"idle" | "loading" | "failed">("idle");
  const [sheet, setSheet] = useState(false);
  const current = useRef(filters);

  const query = (f: Filters, before?: number) =>
    getOperations({ failed: f.failed, userId: f.userId || undefined, serviceId: f.serviceId || undefined, before });

  useEffect(() => {
    current.current = filters;
    // An answer to filters that have changed since is dropped.
    const stale = () => current.current !== filters;
    query(filters).then(
      (next) => {
        if (stale()) return;
        setPage(next);
        setShown(filters);
        setFailed(false);
        setOlder("idle");
      },
      () => !stale() && setFailed(true),
    );
  }, [filters]);

  const loadOlder = () => {
    const asked = filters;
    setOlder("loading");
    query(asked, page!.entries.at(-1)!.id).then(
      (next) => {
        if (current.current !== asked) return;
        setPage((had) => ({ ...next, entries: [...had!.entries, ...next.entries] }));
        setOlder("idle");
      },
      () => current.current === asked && setOlder("failed"),
    );
  };

  const change = (patch: Partial<Filters>) => {
    setFailed(false);
    setFilters((f) => ({ ...f, ...patch }));
  };

  const serviceName = (id: string) => allServices.find((s) => s.id === id)?.name ?? id;
  const picked = [filters.userId, filters.serviceId].filter(Boolean).length;

  const selects = (
    <>
      <select className="input" aria-label="Person" value={filters.userId} onChange={(e) => change({ userId: e.target.value })}>
        <option value="">Everyone</option>
        {page?.people.map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </select>
      <select className="input" aria-label="Service" value={filters.serviceId} onChange={(e) => change({ serviceId: e.target.value })}>
        <option value="">Every service</option>
        {page?.services
          .map((id) => ({ id, name: serviceName(id) }))
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
      </select>
    </>
  );

  /** `below` sits under the sentence, beside the avatar. */
  const sentence = (e: OperationEntry, below?: React.ReactNode) => {
    const user = users.find((u) => u.id === e.userId);
    const object = actionObject(e.action, e.target, serviceName(e.serviceId));
    return (
      <div className="activity-what">
        <Avatar name={e.userName} src={user?.avatar} size={isMobile ? 34 : 32} color={user?.role === "admin" ? "var(--primary)" : "var(--originator-court)"} />
        <div>
          <p className="activity-sentence">
            <strong>{e.userName}</strong> {actionWords(e.action)}
            {object && <>: <strong>{object}</strong></>}
          </p>
          {below}
        </div>
      </div>
    );
  };

  const reason = (e: OperationEntry) => e.error && <span className="activity-reason">{e.error}</span>;

  const list = (entries: OperationEntry[]) =>
    isMobile ? (
      <ul className="activity-list">
        {entries.map((e) => (
          <li key={e.id}>
            {sentence(
              e,
              <>
                <p className="activity-meta">{clock(e.at)}, {serviceName(e.serviceId)}</p>
                {!e.ok && (
                  <p className="activity-failed">
                    <Icon name="warning" size={16} color="var(--error)" />
                    <span>Didn’t work. {reason(e)}</span>
                  </p>
                )}
              </>,
            )}
          </li>
        ))}
      </ul>
    ) : (
      <table className="activity-table">
        <thead>
          <tr>
            <th className="activity-time">Time</th>
            <th>What</th>
            <th className="activity-service">Service</th>
            <th className="activity-result">Result</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              <td className="activity-time">{clock(e.at)}</td>
              <td>{sentence(e)}</td>
              <td>{serviceName(e.serviceId)}</td>
              <td>
                <div className="activity-outcome">
                  <Icon name={e.ok ? "check" : "warning"} size={16} color={e.ok ? "var(--originator-own)" : "var(--error)"} />
                  <div>
                    {e.ok ? "Done" : <strong>Didn’t work</strong>}
                    {reason(e)}
                  </div>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );

  const body = () => {
    if (failed) return <p className="activity-note" role="alert">Couldn’t load the activity.</p>;
    if (!page || shown !== filters) return <RowPlaceholders label="Loading activity…" rows={6} art={{ w: 32, h: 32, radius: 999 }} />;
    if (page.entries.length === 0) {
      return <p className="activity-note">{!filters.failed && !picked ? "Nothing has been changed from Aerie yet." : "Nothing matches these filters."}</p>;
    }
    return (
      <>
        {byDay(page.entries).map(({ day, entries }) => (
          <section key={day} aria-labelledby={`activity-${day}`}>
            <h2 id={`activity-${day}`}>{dayName(day)}</h2>
            {list(entries)}
          </section>
        ))}
        {page.more && (
          <div className="activity-older">
            {older === "failed" && <p role="alert">Couldn’t load older entries.</p>}
            <BusyButton className="btn btn-secondary" busy={older === "loading"} busyText="Loading" onClick={loadOlder}>
              Show older
            </BusyButton>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="activity">
      <div className="activity-filters">
        <div className="activity-chips" role="group" aria-label="Show">
          {([["All", false], ["Didn’t work", true]] as const).map(([label, value]) => (
            <button key={label} type="button" aria-pressed={filters.failed === value} onClick={() => filters.failed !== value && change({ failed: value })}>
              {label}
            </button>
          ))}
        </div>
        {isMobile ? (
          <button type="button" className="btn btn-secondary" onClick={() => setSheet(true)}>
            {picked ? `Filter (${picked})` : "Filter"}
          </button>
        ) : (
          <div className="activity-selects">{selects}</div>
        )}
      </div>
      {body()}
      {isMobile && (
        <ModalShell
          open={sheet}
          sheet
          onClose={() => setSheet(false)}
          title="Filter"
          width={480}
          footer={<button type="button" className="btn btn-primary btn-wide" onClick={() => setSheet(false)}>Done</button>}
        >
          <div className="activity-sheet">{selects}</div>
        </ModalShell>
      )}
    </div>
  );
}
