"use client";
// Everyone's decided requests, for people with `approvals` read, filtered by person and title.
import React, { useEffect, useState } from "react";
import { Toast } from "@/components/modals/Toast";
import { useRefresh } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { EarlierList } from "@/components/views/requests/EarlierList";
import { RemoveRequestDialog } from "@/components/views/requests/RemoveRequestDialog";
import { RequestsSwitch } from "@/components/views/requests/RequestsSwitch";
import { useEarlier } from "@/components/views/requests/useEarlier";
import { atLeast } from "@/lib/auth/sections";
import { MAX_TITLE_FILTER, type EarlierList as List, type EarlierRequest } from "@/lib/media/earlierTypes";

export const TITLE_WAIT_MS = 300;

export function EarlierView() {
  const [person, setPerson] = useState<number | undefined>();
  const [typed, setTyped] = useState("");
  const [title, setTitle] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTitle(typed.trim()), TITLE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  const earlier = useEarlier(true, { everyone: true, person, title: title || undefined });
  // The people come with a first page; they stay while the next one is read.
  const [people, setPeople] = useState<NonNullable<List["people"]>>([]);
  const found = earlier.data?.people;
  if (found && found !== people) setPeople(found);
  const nothing = earlier.data?.ok && earlier.data.items.length === 0;
  const filtered = person !== undefined || title !== "";

  const { levels } = usePortal();
  const refresh = useRefresh();
  const [removing, setRemoving] = useState<EarlierRequest | null>(null);
  // An object, so that the same words twice start the time again.
  const [toast, setToast] = useState<{ message: string } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  const [emptied, setEmptied] = useState(false);
  const removed = (id: string, message: string) => {
    setRemoving(null);
    earlier.drop(id);
    refresh();
    setEmptied(true);
    setToast({ message });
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
          <h1>Earlier requests</h1>
          <RequestsSwitch view="earlier" />
        </header>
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
        {nothing && (
          <p className="myreq-note">
            {earlier.data?.next !== undefined ? "Nothing found so far." : filtered ? "Nothing found." : emptied ? "Nothing left here." : "Nothing has been decided yet."}
          </p>
        )}
        <section className="myreq-group" aria-labelledby="earlier-decided">
          <h2 id="earlier-decided">Decided</h2>
          <EarlierList earlier={earlier} action={remove} />
        </section>
      </div>
      {removing && <RemoveRequestDialog request={removing} onClose={() => setRemoving(null)} onRemoved={(message) => removed(removing.id, message)} />}
      <Toast message={toast?.message ?? null} />
    </div>
  );
}
