"use client";
// ============================================================
// AERIE — "Follow" on the page of a series
// Only says when new episodes are ready; it never asks for more.
// When this device hears nothing yet, it says so after a follow.
// ============================================================
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/primitives";
import { usePortal } from "@/components/portal/PortalProvider";
import { currentSubscription, isInstalled, isIos, pushSupported } from "@/components/notifications/pushClient";
import { atLeast } from "@/lib/auth/sections";
import type { TitleDetail } from "@/lib/media/titleTypes";
import type { FollowState } from "@/app/(portal)/library/follow-actions";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/follows.css";

// Loaded when used, so the page's code doesn't carry the server side.
const actions = () => import("@/app/(portal)/library/follow-actions");

const RETRY = "That didn't work. Please try again.";

/** Why nothing can arrive on this device, or null when it can. */
export function cannotNotify(): { text: string; link?: string } | null {
  if (isIos() && !isInstalled()) return { text: "To be told on this device, add Aerie to your home screen.", link: "Show me how" };
  if (!pushSupported()) return { text: "This browser can't show notifications, so you won't hear about new episodes here." };
  if (Notification.permission === "denied") return { text: "Notifications are blocked on this device.", link: "What to do" };
  return null;
}

const OFF = { text: "Notifications are off on this device.", link: "Turn them on" };

export function FollowButton({ title }: { title: TitleDetail }) {
  const { levels } = usePortal();
  const tvdbId = title.kind === "series" && title.library && atLeast(levels, "library", "read") ? title.tvdbId : undefined;
  const [read, setRead] = useState<{ id: number; state: FollowState } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; link?: string; bad?: boolean } | null>(null);

  useEffect(() => {
    if (!tvdbId) return;
    let here = true;
    void actions()
      .then((a) => a.getFollowStateAction(tvdbId))
      .then((state) => {
        if (here && state) setRead({ id: tvdbId, state });
      })
      .catch(() => {});
    return () => {
      here = false;
    };
  }, [tvdbId]);

  const state = read && read.id === tvdbId ? read.state : null;
  // Following stays undoable even when nothing can be told at the moment.
  if (!tvdbId || !state || !(state.available || state.following)) return null;
  const { following } = state;

  async function toggle(id: number) {
    // The button ignores a second tap; this covers one that arrives before it is drawn.
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const a = await actions();
      let result;
      let blocked: ReturnType<typeof cannotNotify> = null;
      if (following) result = await a.unfollowSeriesAction(id);
      else {
        blocked = cannotNotify();
        const subscription = blocked ? null : await currentSubscription().catch(() => null);
        result = await a.followSeriesAction(id, subscription?.endpoint ?? null);
      }
      if (result.ok) {
        setRead({ id, state: { available: state!.available, following: result.following } });
        if (result.following) setNote(blocked ?? (result.deviceReady ? null : OFF));
      } else setNote({ text: result.message, bad: true });
    } catch {
      setNote({ text: RETRY, bad: true });
    }
    setBusy(false);
  }

  return (
    <>
      <BusyButton
        className="btn btn-secondary title-action follow-button"
        aria-pressed={following}
        busy={busy}
        busyText={following ? "Unfollowing" : "Following"}
        onClick={() => void toggle(tvdbId)}
      >
        <Icon name={following ? "bookmark_added" : "bookmark_add"} size={18} fill={following} /> {following ? "Following" : "Follow"}
      </BusyButton>
      <p className="follow-note" role="status" data-tone={note?.bad ? "bad" : undefined}>
        {note && (
          <>
            {note.text} {note.link && <Link href="/notifications">{note.link}</Link>}
          </>
        )}
      </p>
    </>
  );
}
