"use client";
// "Something's wrong" on a title page: for people who may ask for titles, on a title that is here.
import React, { useState } from "react";
import { ReportButton, ReportProblem } from "@/components/issues/ReportProblem";
import { usePortal } from "@/components/portal/PortalProvider";
import { atLeast } from "@/lib/auth/sections";
import type { TitleDetail } from "@/lib/media/titleTypes";

export function TitleReport({ title }: { title: TitleDetail }) {
  const { levels } = usePortal();
  const [open, setOpen] = useState(false);
  const library = title.library;
  const here = library != null && (library.file != null || library.state === "available" || library.state === "partial");
  if (!here || !atLeast(levels, "requests", "write") || !(title.tmdbId || title.tvdbId)) return null;
  const name = title.title ?? "this title";
  return (
    <>
      <ReportButton title={name} className="title-action" onClick={() => setOpen(true)} />
      {open && <ReportProblem target={{ kind: title.kind, tmdbId: title.tmdbId, tvdbId: title.tvdbId, title: name }} onClose={() => setOpen(false)} />}
    </>
  );
}
