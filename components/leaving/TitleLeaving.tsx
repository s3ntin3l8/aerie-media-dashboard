"use client";
// ============================================================
// AERIE — a title's page saying it is leaving soon, with
// "Please keep" for who may ask. Nothing when it isn't.
// ============================================================
import React from "react";
import { KeepAnswer, KeepButton, useKeep } from "@/components/leaving/KeepButton";
import { useLeaving } from "@/components/leaving/useLeaving";
import { couldLeaveText, keepLeftText } from "@/lib/media/leavingTypes";
import type { TitleDetail } from "@/lib/media/titleTypes";
import "@/styles/leaving.css";

export function TitleLeaving({ title }: { title: TitleDetail }) {
  const id = title.kind === "movie" ? title.tmdbId : title.tvdbId;
  const { data, reload } = useLeaving(Boolean(title.library));
  const { keep, result, sending, keeping } = useKeep(reload);
  const item = data?.items.find((i) => i.kind === title.kind && i.externalId === id);
  if (!item && !result) return null;
  const left = data?.keepLeft;
  return (
    <section className="title-leaving" aria-label="Leaving soon">
      {item && <p className="leaving-when">Leaving soon. {couldLeaveText(item.until)}.</p>}
      {item && left !== undefined && (
        <>
          <KeepButton label="Please keep this" name={item.title} busy={keeping === `${item.kind}:${item.externalId}`} disabled={sending || left === 0} onClick={() => keep(item.kind, item.externalId)} />
          <p className="leaving-left">{keepLeftText(left)}</p>
        </>
      )}
      <KeepAnswer result={result} />
    </section>
  );
}
