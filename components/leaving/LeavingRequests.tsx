"use client";
// ============================================================
// AERIE — on the Requests page: what the person asked for that is
// leaving soon. Last on the page.
// ============================================================
import React from "react";
import { KeepAnswer, KeepButton, useKeep } from "@/components/leaving/KeepButton";
import { TitleLink } from "@/components/title/TitleLink";
import { Cover } from "@/components/views/discover/Cover";
import { couldLeaveText, keepLeftText, type LeavingList } from "@/lib/media/leavingTypes";
import "@/styles/leaving.css";

export function LeavingRequests({ data, onKept }: { data: LeavingList | null; onKept: () => void }) {
  const { keep, result, sending, keeping } = useKeep(onKept);
  const items = data?.items ?? [];
  if (items.length === 0 && !result) return null;
  const left = data?.keepLeft;
  return (
    <section className="myreq-group" aria-labelledby="myreq-leaving">
      <h2 id="myreq-leaving">Leaving soon</h2>
      <ul>
        {items.map((item) => (
          <li key={`${item.kind}:${item.externalId}`} className="leaving-item">
            <Cover art={item.poster} kind={item.kind} />
            <div className="leaving-text">
              <h3>
                <TitleLink kind={item.kind} tmdbId={item.tmdbId} tvdbId={item.kind === "series" ? item.externalId : undefined}>
                  {item.title}
                </TitleLink>{" "}
                <span>{[item.kind === "series" ? "Series" : "Movie", item.year].filter(Boolean).join(", ")}</span>
              </h3>
              <p className="leaving-when">{couldLeaveText(item.until)}</p>
              <p>
                It hasn’t been watched for a long time.
                {item.askedAt && ` You asked for it in ${new Date(item.askedAt).getUTCFullYear()}.`}
              </p>
            </div>
            {left !== undefined && (
              <KeepButton label="Please keep it" name={item.title} busy={keeping === `${item.kind}:${item.externalId}`} disabled={sending || left === 0} onClick={() => keep(item.kind, item.externalId)} />
            )}
          </li>
        ))}
      </ul>
      {items.length > 0 && left !== undefined && <p className="leaving-left">{keepLeftText(left)}</p>}
      <KeepAnswer result={result} />
    </section>
  );
}
