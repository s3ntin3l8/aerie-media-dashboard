"use client";
// ============================================================
// AERIE — the series you follow, one view for desktop and phone
// ============================================================
import React, { useState } from "react";
import Link from "next/link";
import { useListMotion } from "@/components/hooks/useListMotion";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { unfollowSeriesAction } from "@/app/(portal)/library/follow-actions";
import { isPlainClick, rememberTitle } from "@/components/portal/useOpenApp";
import { titleHref } from "@/lib/media/titleHref";
import { BusyButton } from "@/components/BusyButton";

export interface FollowedItem {
  tvdbId: number;
  /** Missing while it can't be read. */
  title?: string;
  year?: number;
}

/** `items` is null when the list itself can't be read. */
export function Following({ items }: { items: FollowedItem[] | null }) {
  const phone = useIsMobile();
  const listMotion = useListMotion();
  const [stopped, setStopped] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const list = items?.filter((i) => !stopped.has(i.tvdbId)) ?? [];

  async function stop(item: FollowedItem) {
    if (busy !== null) return;
    setBusy(item.tvdbId);
    setMessage(null);
    try {
      const result = await unfollowSeriesAction(item.tvdbId);
      if (result.ok) {
        setStopped((s) => new Set(s).add(item.tvdbId));
        setMessage({ text: `You no longer follow ${item.title ?? "that series"}.` });
      } else setMessage({ text: result.message, bad: true });
    } catch {
      setMessage({ text: "That didn't work. Please try again.", bad: true });
    }
    setBusy(null);
  }

  return (
    <div className="follows custom-scrollbar" data-phone={phone || undefined}>
      <header>
        <h1>Series you follow</h1>
        <p>You hear from Aerie when new episodes are ready. Following never asks for new seasons.</p>
      </header>
      <p className="follows-result" role="status" data-tone={message?.bad ? "bad" : undefined}>
        {message?.text}
      </p>
      {items === null ? (
        <p role="alert">The list can’t be shown right now. Please try again later.</p>
      ) : (
        <>
          {list.length === 0 && <p>You don’t follow any series. Open a series and tap “Follow”.</p>}
          {/* Stays when empty, so that the last row can fade too. */}
          <ul ref={listMotion}>
            {list.map((item) => {
              const name = item.title ?? "A series whose name can’t be read right now";
              return (
                <li key={item.tvdbId}>
                  <Link
                    href={titleHref({ kind: "series", tvdbId: item.tvdbId })!}
                    onClick={(e) => {
                      if (isPlainClick(e)) rememberTitle(titleHref({ kind: "series", tvdbId: item.tvdbId })!);
                    }}
                  >
                    <strong>{name}</strong>
                    {item.year ? <span>{item.year}</span> : null}
                  </Link>
                  <BusyButton className="btn btn-tonal" busy={busy === item.tvdbId} busyText="Stopping" aria-label={`Stop following ${name}`} onClick={() => void stop(item)}>
                    Stop
                  </BusyButton>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
