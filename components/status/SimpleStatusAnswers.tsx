"use client";
// ============================================================
// AERIE — the simple status itself: headline and four answers
// The same content in the desktop panel, the phone's sheet and
// /status/simple. A state is always words and an icon, not only colour.
// ============================================================
import React from "react";
import { Icon } from "@/components/primitives";
import { AppLink } from "@/components/portal/AppLink";
import { StatusNotices } from "@/components/announcements/StatusNotices";
import { usePlannedBreak } from "@/components/announcements/usePlannedBreak";
import { WatchingLink } from "@/components/status/WatchingLink";
import { serviceIdFromPath } from "@/lib/embed/keepAlive";
import type { QuestionKey, SimpleStatus, StatusTone } from "@/lib/simpleStatus";

export const TONE_ICON: Record<StatusTone, string> = { ok: "check", warn: "warning", bad: "error", unknown: "help", planned: "schedule" };
const QUESTION_ICON: Record<QuestionKey, string> = { watching: "play_circle", requesting: "bookmark", titles: "download", speed: "bolt" };

/** A reading that told us nothing was only tried, not checked. */
function checkedText({ checkedAt, chip }: SimpleStatus): string {
  const verb = chip.tone === "unknown" ? "Last tried" : "Checked";
  const minutes = Math.floor((Date.now() - Date.parse(checkedAt)) / 60_000);
  if (!(minutes >= 1)) return `${verb} a few seconds ago`;
  return minutes === 1 ? `${verb} a minute ago` : `${verb} ${minutes} minutes ago`;
}

export function SimpleStatusAnswers({ status, heading: Heading = "h2", headingId, onNavigate }: {
  status: SimpleStatus;
  heading?: "h1" | "h2";
  headingId?: string;
  onNavigate?: () => void;
}) {
  const planned = usePlannedBreak(status.plannedUntil);
  return (
    <div className="aerie-status">
      <Heading id={headingId} className="aerie-status-headline">{status.chip.tone === "planned" ? planned : status.headline}</Heading>
      <p className="aerie-status-detail">{status.detail}</p>
      {status.link && (
        <AppLink app={serviceIdFromPath(status.link.href) ?? ""} className="aerie-status-link" onClick={onNavigate}>
          <span aria-hidden="true"><Icon name="play_arrow" size={20} /></span>
          {status.link.label}
        </AppLink>
      )}
      <StatusNotices notices={status.notices} />
      {status.answers.length > 0 && (
        <ul className="aerie-status-list">
          {status.answers.map((a) => (
            <li key={a.key} data-tone={a.tone}>
              <span className="aerie-status-mark" aria-hidden="true">
                <Icon name={QUESTION_ICON[a.key]} size={20} />
              </span>
              <span className="aerie-status-title">{a.title}</span>
              <span className="aerie-status-word">
                <span aria-hidden="true"><Icon name={TONE_ICON[a.tone]} size={16} /></span>
                {a.word}
              </span>
              <span className="aerie-status-text">{a.tone === "planned" ? `${planned}.` : a.text}</span>
            </li>
          ))}
        </ul>
      )}
      <WatchingLink onNavigate={onNavigate} />
      <p className="aerie-status-checked" suppressHydrationWarning>{checkedText(status)}</p>
    </div>
  );
}
