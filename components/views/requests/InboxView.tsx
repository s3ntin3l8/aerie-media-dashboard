"use client";
// ============================================================
// AERIE — the approval inbox: everyone's waiting requests
// For people with `approvals` read. On a phone a request opens its
// own page; ?request=<id> keeps the back button working.
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { Toast } from "@/components/modals/Toast";
import { usePortal } from "@/components/portal/PortalProvider";
import { DeclineDialog } from "@/components/requests/DeclineDialog";
import { useDecisions } from "@/components/requests/useDecisions";
import { RequestsSwitch } from "@/components/views/requests/RequestsSwitch";
import { useWaiting } from "@/components/views/requests/useWaiting";
import { WaitingDetail } from "@/components/views/requests/WaitingDetail";
import { WaitingRow, type WaitingActions } from "@/components/views/requests/WaitingRow";
import { atLeast } from "@/lib/auth/sections";
import { inboxHeadline } from "@/lib/requests/waitingTypes";

const inUrl = () => new URLSearchParams(window.location.search).get("request");

export function InboxView() {
  const { levels } = usePortal();
  const phone = useIsMobile();
  const { data, reload } = useWaiting();
  const decisions = useDecisions(reload);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const read = () => setOpen(inUrl());
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const items = data?.items ?? [];
  const selected = phone ? items.find((r) => r.id === open) : undefined;
  const show = (id: string) => {
    window.history.pushState({ inbox: true }, "", `/requests?request=${encodeURIComponent(id)}`);
    setOpen(id);
  };
  // A page opened by its address has nothing of ours to go back to.
  const back = () => {
    if (window.history.state?.inbox) return window.history.back();
    window.history.replaceState(null, "", "/requests");
    setOpen(null);
  };

  // Decided, here or elsewhere: its page is gone.
  const gone = phone && open != null && data?.ok === true && !selected;
  useEffect(() => {
    if (!gone) return;
    window.history.replaceState(null, "", "/requests");
  }, [gone]);

  // With room for the whole list, a request named by the address is brought into view, once.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (phone || !open || shown.current === open) return;
    const row = [...document.querySelectorAll<HTMLElement>("[data-request]")].find((el) => el.dataset.request === open);
    if (!row) return;
    shown.current = open;
    row.scrollIntoView({ block: "center" });
  }, [phone, open, data]);

  const actions: WaitingActions = {
    write: atLeast(levels, "approvals", "write"),
    busy: decisions.busy,
    onApprove: (r) => void decisions.decide(r.id, "approve"),
    onDecline: (r) => decisions.setDeclining({ id: r.id, title: r.title, requesterName: r.requesterName }),
  };

  return (
    <div className="myreq inbox custom-scrollbar">
      {selected ? (
        <WaitingDetail request={selected} count={items.length} onBack={back} {...actions} />
      ) : (
        <div className="myreq-page">
          <header className="myreq-head">
            <h1>{inboxHeadline(data)}</h1>
            {atLeast(levels, "requests", "read") && <RequestsSwitch yours={false} />}
          </header>
          {data?.ok && items.length === 0 && <p className="myreq-note">What people ask for shows up here when it needs an OK.</p>}
          {items.length > 0 && (
            <section className="myreq-group inbox-group" aria-labelledby="inbox-watch">
              <h2 id="inbox-watch">Would like to watch</h2>
              <ul>
                {items.map((r) => (
                  <WaitingRow key={r.id} request={r} onOpen={phone ? (x) => show(x.id) : undefined} {...actions} />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {decisions.declining && <DeclineDialog key={decisions.declining.id} target={decisions.declining} decisions={decisions} />}
      <Toast message={decisions.toast} />
    </div>
  );
}
