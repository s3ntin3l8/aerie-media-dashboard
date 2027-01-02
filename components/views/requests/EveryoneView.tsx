"use client";
// Everyone's decided requests, for people with `approvals` read, filtered by status (in the address),
// person and title.
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useMessage } from "@/components/portal/MessageProvider";
import { useRefresh } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { EarlierList } from "@/components/views/requests/EarlierList";
import { RemoveRequestDialog } from "@/components/views/requests/RemoveRequestDialog";
import { RequestsSwitch } from "@/components/views/requests/RequestsSwitch";
import { useEarlier } from "@/components/views/requests/useEarlier";
import { atLeast } from "@/lib/auth/sections";
import { MAX_TITLE_FILTER, type EarlierList as List, type EarlierRequest, type EarlierStatus } from "@/lib/media/earlierTypes";

export const TITLE_WAIT_MS = 300;

const CHIPS: [EarlierStatus | undefined, string][] = [
  [undefined, "All"],
  ["way", "On their way"],
  ["ready", "Ready"],
  ["declined", "Declined"],
];

export function EveryoneView({ status }: { status?: EarlierStatus }) {
  const [person, setPerson] = useState<number | undefined>();
  const [typed, setTyped] = useState("");
  const [title, setTitle] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTitle(typed.trim()), TITLE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  const earlier = useEarlier(true, { everyone: true, person, title: title || undefined, status });
  // The people come with a first page; they stay while the next one is read.
  const [people, setPeople] = useState<NonNullable<List["people"]>>([]);
  const found = earlier.data?.people;
  if (found && found !== people) setPeople(found);
  const nothing = earlier.data?.ok && earlier.data.items.length === 0;
  const filtered = status !== undefined || person !== undefined || title !== "";

  const { levels } = usePortal();
  const refresh = useRefresh();
  const [removing, setRemoving] = useState<EarlierRequest | null>(null);
  const { show } = useMessage();
  const [emptied, setEmptied] = useState(false);
  const removed = (id: string, message: string) => {
    setRemoving(null);
    earlier.drop(id);
    refresh();
    setEmptied(true);
    show({ text: message, tone: "ok" });
  };
  const remove = atLeast(levels, "library", "write")
    ? (r: EarlierRequest) =>
        r.state === "approved" && (
          <button type="button" className="btn btn-secondary" aria-label={`Remove request for ${r.title}`} onClick={() => setRemoving(r)}>
            Remove request
          </button>
        )
    : undefined;

  return (
    <div className="myreq inbox custom-scrollbar">
      <div className="myreq-page">
        <header className="myreq-head">
          <h1>Everyone’s requests</h1>
          <RequestsSwitch view="everyone" />
        </header>
        <nav className="everyone-chips" aria-label="Status">
          {CHIPS.map(([value, text]) => (
            <Link key={text} href={value ? `/requests?view=everyone&status=${value}` : "/requests?view=everyone"} aria-current={value === status ? "page" : undefined} scroll={false}>
              {text}
            </Link>
          ))}
        </nav>
        <div className="earlier-filters">
          <label>
            <span>Person</span>
            <select value={person ?? ""} onChange={(e) => setPerson(Number(e.target.value) || undefined)}>
              <option value="">Everyone</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Title</span>
            <input type="search" value={typed} maxLength={MAX_TITLE_FILTER} onChange={(e) => setTyped(e.target.value)} />
          </label>
        </div>
        {earlier.data?.uncertain && <p className="myreq-note">Radarr or Sonarr can’t be read right now, so the status isn’t certain.</p>}
        {nothing && (
          <p className="myreq-note">
            {earlier.data?.next !== undefined ? "Nothing found so far." : filtered ? "Nothing found." : emptied ? "Nothing left here." : "Nothing has been decided yet."}
          </p>
        )}
        <section className="myreq-group everyone-group" aria-labelledby="everyone-list">
          {/* Not shown: the rows' headings need one above them. */}
          <h2 id="everyone-list" className="sr-only">Requests</h2>
          <EarlierList earlier={earlier} action={remove} everyone />
        </section>
      </div>
      {removing && <RemoveRequestDialog request={removing} onClose={() => setRemoving(null)} onRemoved={(message) => removed(removing.id, message)} />}
    </div>
  );
}
