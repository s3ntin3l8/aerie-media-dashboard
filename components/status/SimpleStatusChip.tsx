"use client";
// ============================================================
// AERIE — the short status in the top bar, desktop and phone
// Opens the four answers: a panel on desktop, a bottom sheet on a
// phone. People with `system` write get the System page's problem
// count (lib/systemProblems.ts) and a link to it instead.
// ============================================================
import React, { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/primitives";
import { usePortal } from "@/components/portal/PortalProvider";
import { useDialogFocus } from "@/components/portal/AllApps";
import { useSimpleStatus } from "@/components/hooks/useSimpleStatus";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { useSystemProblems } from "@/components/hooks/useSystemProblems";
import { plannedChip, usePlannedBreak } from "@/components/announcements/usePlannedBreak";
import { SimpleStatusAnswers, TONE_ICON } from "@/components/status/SimpleStatusAnswers";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import type { SimpleStatus, StatusTone } from "@/lib/simpleStatus";

/** Where the chip leads for people with `system` write. */
export const SERVICES_PAGE = "/system";

/** `brief` → beside the watching chip on a phone: the icon, and the number of problems if there are any. */
export function SimpleStatusChip({ phone = false, brief = false }: { phone?: boolean; brief?: boolean }) {
  const { levels = NO_LEVELS } = usePortal();
  if (!atLeast(levels, "system", "read")) return null;
  return atLeast(levels, "system", "write") ? <ManagerChip phone={phone} brief={brief} /> : <PlainChip phone={phone} brief={brief} />;
}

function ChipBody({ tone, text, short, phone }: { tone: StatusTone; text: string; short: string; phone: boolean }) {
  return (
    <>
      <span className="aerie-status-glyph" aria-hidden="true">
        <Icon name={TONE_ICON[tone]} size={18} />
      </span>
      {(phone ? short : text) && <span aria-hidden="true">{phone ? short : text}</span>}
      <span className="sr-only">Status: {text}</span>
    </>
  );
}

/** For people with `system` write: what System lists, and the way there. */
function ManagerChip({ phone, brief }: { phone: boolean; brief: boolean }) {
  const { problems, summary: { tone, chip } } = useSystemProblems();
  const short = brief ? String(problems.length || "") : tone === "unknown" ? "Unknown" : chip;
  return (
    <Link href={SERVICES_PAGE} className="aerie-status-chip" data-tone={tone}>
      <ChipBody tone={tone} text={chip} short={short} phone={phone} />
    </Link>
  );
}

function PlainChip({ phone, brief }: { phone: boolean; brief: boolean }) {
  const status = useSimpleStatus(useViewerUrl()("/api/status/simple"), true);
  const pathname = usePathname();
  // Open on the page it was opened on: going elsewhere closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  /** How far the chip's right edge is from the window's: the panel grows out of there. */
  const [fromRight, setFromRight] = useState(0);
  const planned = usePlannedBreak(status?.plannedUntil);
  // The marker lets a screenshot wait for the chip (visual/hooks.mjs).
  if (!status) return <span hidden data-status-loading="" />;
  const open = openOn === pathname;
  const said = status.chip.tone === "planned" ? plannedChip(planned) : status.chip;

  return (
    <div className="aerie-status-anchor">
      <button
        type="button"
        className="aerie-status-chip"
        data-tone={status.chip.tone}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(e) => {
          setFromRight(document.documentElement.clientWidth - e.currentTarget.getBoundingClientRect().right);
          setOpenOn(open ? null : pathname);
        }}
      >
        <ChipBody tone={status.chip.tone} text={said.text} short={brief ? "" : said.short} phone={phone} />
      </button>
      {open && <StatusDialog status={status} phone={phone} fromRight={fromRight} onClose={() => setOpenOn(null)} />}
    </div>
  );
}

function StatusDialog({ status, phone, fromRight, onClose }: { status: SimpleStatus; phone: boolean; fromRight: number; onClose: () => void }) {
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
        style={{ "--from-right": `${fromRight}px` } as React.CSSProperties}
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
