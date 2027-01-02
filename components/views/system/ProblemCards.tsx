"use client";
// ============================================================
// AERIE — one card per problem, with what to do about it, and the
// dismissed ones under them
// ============================================================
import React, { useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { restartServiceContainer } from "@/app/(portal)/admin/actions";
import { Icon } from "@/components/primitives";
import { useDismissProblem } from "@/components/hooks/useDismissProblem";
import { useListMotion } from "@/components/hooks/useListMotion";
import { LogsModal } from "@/components/modals/LogsModal";
import { AppLink } from "@/components/portal/AppLink";
import { useRefresh, useSnapshot } from "@/components/portal/DataProvider";
import { useDialogFocus } from "@/components/portal/AllApps";
import { usePortal } from "@/components/portal/PortalProvider";
import { DismissedProblems } from "@/components/views/system/DismissedProblems";
import { servicePagePath } from "@/lib/admin/serviceForm";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import type { Dismissal } from "@/lib/dismissals";
import type { Problem } from "@/lib/systemProblems";
import type { Service } from "@/lib/types";
import { BusyButton } from "@/components/BusyButton";

export function ProblemCards({ problems, dismissed, services, phone }: { problems: Problem[]; dismissed: Dismissal[]; services: Service[]; phone: boolean }) {
  // Only admins are sent `lokiConfigured`, and only they may read logs.
  const lokiConfigured = useSnapshot((s) => s.lokiConfigured) ?? false;
  const refresh = useRefresh();
  const { levels = NO_LEVELS } = usePortal();
  const canFreeSpace = atLeast(levels, "library", "write");
  const [restartFor, setRestartFor] = useState<Service | null>(null);
  const [logsFor, setLogsFor] = useState<Service | null>(null);
  const [pending, startRestart] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const { dismiss, restore } = useDismissProblem();
  const listMotion = useListMotion();
  const closeButtons = useRef(new Map<string, HTMLButtonElement>());
  const toggle = useRef<HTMLButtonElement>(null);
  // The pressed button goes with its card or line: a dismissed one leaves the focus on "3 dismissed",
  // one that is shown again on its card. The same when saving failed and it goes back.
  const [moved, setMoved] = useState<{ key: string; shown: boolean } | null>(null);
  useEffect(() => {
    if (!moved || document.activeElement !== document.body) return;
    ((moved.shown && closeButtons.current.get(moved.key)) || toggle.current)?.focus({ preventScroll: true });
  }, [moved]);

  const move = async (key: string, shown: boolean, saving: Promise<boolean>) => {
    setMoved({ key, shown });
    if (!(await saving)) setMoved({ key, shown: !shown });
  };

  const restart = (s: Service) =>
    startRestart(async () => {
      try {
        await restartServiceContainer(s.id);
        setResult({ ok: true, text: `Restarting ${s.name}…` });
        refresh();
      } catch (e) {
        setResult({ ok: false, text: e instanceof Error ? e.message : `Failed to restart ${s.name}` });
      }
      setRestartFor(null);
    });

  return (
    <>
      {result && (
        <p role={result.ok ? "status" : "alert"} className="aerie-system-result" data-tone={result.ok ? "ok" : "bad"}>
          {result.text}
        </p>
      )}
      {/* Stays when empty (system.css), so that the last card can fade too. */}
      <ul ref={listMotion} className="aerie-problems">
        {problems.map((p) => {
          // Found only among what this person may see: nothing opens a hidden app.
          const about = services.find((s) => s.id === p.serviceId);
          const service = p.kind === "service" ? about : undefined;
          const warned = p.kind === "warning" ? about : undefined;
          const canLogs = Boolean(service && lokiConfigured);
          const canSpace = p.kind === "disk" && canFreeSpace;
          return (
            <li key={p.key} data-tone={p.tone}>
              <span className="aerie-problem-mark" aria-hidden="true">
                <Icon name={p.tone === "bad" ? "error" : "warning"} size={22} />
              </span>
              <div>
                <h2>{p.title}</h2>
                <p>{p.text}</p>
                {(service || warned || canSpace || p.href || p.kind === "key") && (
                  <div className="aerie-problem-actions">
                    {service?.canRestart && (
                      <button data-changes type="button" className="btn btn-primary" onClick={() => setRestartFor(service)}>
                        Restart
                      </button>
                    )}
                    {service && (
                      <AppLink app={service.id} className="btn btn-secondary">
                        Open {service.name}
                      </AppLink>
                    )}
                    {warned && (
                      <AppLink app={warned.id} at={p.openAt} className="btn btn-primary aerie-problem-open">
                        Open {warned.name}
                      </AppLink>
                    )}
                    {canLogs && (
                      <button type="button" className="btn btn-secondary" data-offline-ok onClick={() => setLogsFor(service!)}>
                        View logs
                      </button>
                    )}
                    {p.kind === "key" && (
                      <Link className="btn btn-primary" href={servicePagePath(p.serviceId!)}>
                        Enter a new key
                      </Link>
                    )}
                    {canSpace && (
                      <Link className="btn btn-primary" href="/library/space">
                        Free up space
                      </Link>
                    )}
                    {p.href && (
                      <a className="btn btn-secondary" href={p.href} target="_blank" rel="noopener noreferrer">
                        How to fix it
                        <span aria-hidden="true"><Icon name="open_in_new" size={16} /></span>
                      </a>
                    )}
                  </div>
                )}
              </div>
              <button
                ref={(el) => {
                  if (!el) return;
                  const buttons = closeButtons.current;
                  buttons.set(p.key, el);
                  return () => void buttons.delete(p.key);
                }}
                data-changes
                type="button"
                className="btn btn-ghost btn-icon aerie-problem-close"
                aria-label={`Dismiss: ${p.title}`}
                onClick={() => void move(p.key, false, dismiss(p))}
              >
                <span aria-hidden="true"><Icon name="close" size={20} /></span>
              </button>
            </li>
          );
        })}
      </ul>
      <DismissedProblems
        dismissed={dismissed}
        toggleRef={toggle}
        onRestore={(d) => void move(d.key, true, restore(d.key, d.title))}
      />
      {restartFor && (
        <ConfirmRestart service={restartFor} phone={phone} pending={pending} onClose={() => setRestartFor(null)} onConfirm={() => restart(restartFor)} />
      )}
      {logsFor && (
        <LogsModal open serviceId={logsFor.id} serviceName={logsFor.name} logoSlug={logsFor.logoSlug} onClose={() => setLogsFor(null)} />
      )}
    </>
  );
}

function ConfirmRestart({ service, phone, pending, onClose, onConfirm }: {
  service: Service;
  phone: boolean;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  useDialogFocus(panelRef, onClose);
  return createPortal(
    <div className={phone ? "aerie-status-scrim" : "aerie-status-scrim aerie-system-scrim"} onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        className={phone ? "aerie-status-sheet" : "aerie-status-sheet aerie-system-dialog"}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={headingId} className="aerie-status-headline">Restart {service.name}?</h2>
        <p className="aerie-status-detail">It is unavailable for a moment while it starts again.</p>
        <div className="aerie-system-confirm btn-foot">
          <button type="button" className="btn btn-secondary" data-offline-ok onClick={onClose}>Cancel</button>
          <BusyButton data-changes className="btn btn-primary" busy={pending} busyText="Restarting" onClick={onConfirm}>
            Restart
          </BusyButton>
        </div>
      </div>
    </div>,
    document.body,
  );
}
