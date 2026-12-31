"use client";
// ============================================================
// AERIE — one card per problem, with what to do about it
// ============================================================
import React, { useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { restartServiceContainer } from "@/app/(portal)/admin/actions";
import { Icon } from "@/components/primitives";
import { LogsModal } from "@/components/modals/LogsModal";
import { useData, useRefresh } from "@/components/portal/DataProvider";
import { useDialogFocus } from "@/components/portal/AllApps";
import { usePortal } from "@/components/portal/PortalProvider";
import { servicePagePath } from "@/lib/admin/serviceForm";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import type { Problem } from "@/lib/systemProblems";
import type { Service } from "@/lib/types";

export function ProblemCards({ problems, services, phone }: { problems: Problem[]; services: Service[]; phone: boolean }) {
  // Only admins are sent `lokiConfigured`, and only they may read logs.
  const { lokiConfigured = false } = useData();
  const refresh = useRefresh();
  const { levels = NO_LEVELS } = usePortal();
  const canFreeSpace = atLeast(levels, "library", "write");
  const [restartFor, setRestartFor] = useState<Service | null>(null);
  const [logsFor, setLogsFor] = useState<Service | null>(null);
  const [pending, startRestart] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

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
      {problems.length > 0 && (
        <ul className="aerie-problems">
          {problems.map((p) => {
            const service = p.kind === "service" ? services.find((s) => s.id === p.serviceId) : undefined;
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
                  {(service?.canRestart || canLogs || canSpace || p.href || p.kind === "key") && (
                    <div className="aerie-problem-actions">
                      {service?.canRestart && (
                        <button data-changes type="button" className="aerie-system-btn aerie-system-btn--main" onClick={() => setRestartFor(service)}>
                          Restart
                        </button>
                      )}
                      {canLogs && (
                        <button type="button" className="aerie-system-btn" onClick={() => setLogsFor(service!)}>
                          View logs
                        </button>
                      )}
                      {p.kind === "key" && (
                        <Link className="aerie-system-btn aerie-system-btn--main" href={servicePagePath(p.serviceId!)}>
                          Enter a new key
                        </Link>
                      )}
                      {canSpace && (
                        <Link className="aerie-system-btn aerie-system-btn--main" href="/library/space">
                          Free up space
                        </Link>
                      )}
                      {p.href && (
                        <a className="aerie-system-btn" href={p.href} target="_blank" rel="noopener noreferrer">
                          How to fix it
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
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
        <div className="aerie-system-confirm">
          <button type="button" className="aerie-system-btn" onClick={onClose}>Cancel</button>
          <button data-changes type="button" className="aerie-system-btn aerie-system-btn--main" disabled={pending} onClick={onConfirm}>
            {pending ? "Restarting…" : "Restart"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
