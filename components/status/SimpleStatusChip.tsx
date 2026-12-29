"use client";
// ============================================================
// AERIE — the short status in the top bar, desktop and phone
// Opens the four answers: a panel on desktop, a bottom sheet on a
// phone. People with `system` write get the number of problems and a
// link to the services page instead.
// ============================================================
import React, { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/primitives";
import { usePortal } from "@/components/portal/PortalProvider";
import { useDialogFocus } from "@/components/portal/AllApps";
import { useSimpleStatus } from "@/components/hooks/useSimpleStatus";
import { SimpleStatusAnswers, TONE_ICON } from "@/components/status/SimpleStatusAnswers";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import type { SimpleStatus } from "@/lib/simpleStatus";

/** Where the chip leads for people with `system` write. */
export const SERVICES_PAGE = "/status";

export function SimpleStatusChip({ phone = false }: { phone?: boolean }) {
  const { levels = NO_LEVELS, role, realRole } = usePortal();
  const previewing = realRole === "admin" && role !== "admin";
  const url = previewing ? "/api/status/simple?as=friend" : "/api/status/simple";
  const reads = atLeast(levels, "system", "read");
  const status = useSimpleStatus(url, reads);
  const pathname = usePathname();
  // Open on the page it was opened on: going elsewhere closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  // The marker lets a screenshot wait for the chip (visual/hooks.mjs).
  if (!status) return reads ? <span hidden data-status-loading="" /> : null;
  const open = openOn === pathname;
  const manages = atLeast(levels, "system", "write");

  const problems = manages ? (status.problems ?? 0) : 0;
  const count = `${problems} ${problems === 1 ? "problem" : "problems"}`;
  const text = problems > 0 ? count : status.chip.text;
  const short = problems > 0 ? count : status.chip.short;
  const body = (
    <>
      <span className="aerie-status-glyph" aria-hidden="true">
        <Icon name={TONE_ICON[status.chip.tone]} size={18} />
      </span>
      <span aria-hidden="true">{phone ? short : text}</span>
      <span className="sr-only">Status: {text}</span>
    </>
  );

  if (manages) {
    return (
      <Link href={SERVICES_PAGE} className="aerie-status-chip" data-tone={status.chip.tone}>
        {body}
      </Link>
    );
  }
  return (
    <div className="aerie-status-anchor">
      <button
        type="button"
        className="aerie-status-chip"
        data-tone={status.chip.tone}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpenOn(open ? null : pathname)}
      >
        {body}
      </button>
      {open && <StatusDialog status={status} phone={phone} onClose={() => setOpenOn(null)} />}
    </div>
  );
}

function StatusDialog({ status, phone, onClose }: { status: SimpleStatus; phone: boolean; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  useDialogFocus(panelRef, onClose);
  const dialog = (
    <div className={phone ? "aerie-status-scrim" : "aerie-status-scrim aerie-status-scrim--clear"} onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        className={phone ? "aerie-status-sheet" : "aerie-status-panel"}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="aerie-shell-btn aerie-status-close" aria-label="Close" onClick={onClose}>
          <span aria-hidden="true"><Icon name="close" size={20} /></span>
        </button>
        <SimpleStatusAnswers status={status} headingId={headingId} onNavigate={onClose} />
      </div>
    </div>
  );
  // Out of the top bar's stacking context, so it lies over the whole shell.
  return createPortal(dialog, document.body);
}
