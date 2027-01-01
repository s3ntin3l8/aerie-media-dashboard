"use client";
// ============================================================
// AERIE — "Something's wrong": the button and its dialog
// The dialog (and the server action with it) is loaded on the
// first opening (components/modals/lazyDialog.tsx). It is put on the page's body, so a sticky footer
// around the button can't keep it under the bars.
// ============================================================
import React from "react";
import { createPortal } from "react-dom";
import { lazyDialog } from "@/components/modals/lazyDialog";
import { Icon } from "@/components/primitives";
import type { ReportTarget } from "@/components/issues/ReportDialog";
import "@/styles/reports.css";

export type { ReportTarget };

const ReportDialog = lazyDialog(
  () => import("@/components/issues/ReportDialog").then((m) => m.default),
  ({ target }: React.ComponentProps<typeof import("@/components/issues/ReportDialog").default>) => ({ title: "What’s wrong with it?", sub: target.title, sheet: true, width: 480 }),
);

export function ReportButton({ title, className = "", onClick }: { title: string; className?: string; onClick: () => void }) {
  return (
    <button type="button" className={`btn btn-secondary report-button ${className}`} aria-label={`Something’s wrong with ${title}`} onClick={onClick} {...ReportDialog.preloadOn}>
      <span aria-hidden="true"><Icon name="warning" size={18} /></span> Something’s wrong
    </button>
  );
}

export function ReportProblem({ target, onClose, onSent }: { target: ReportTarget; onClose: () => void; onSent?: () => void }) {
  return createPortal(
    <ReportDialog target={target} onClose={onClose} onSent={onSent} />,
    document.body,
  );
}
