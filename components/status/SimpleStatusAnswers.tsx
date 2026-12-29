"use client";
// ============================================================
// AERIE — the simple status itself: headline and four answers
// The same content in the desktop panel, the phone's sheet and
// /status/simple. A state is always words and an icon, not only colour.
// ============================================================
import React from "react";
import Link from "next/link";
import { Icon } from "@/components/primitives";
import type { QuestionKey, SimpleStatus, StatusTone } from "@/lib/simpleStatus";

export const TONE_ICON: Record<StatusTone, string> = { ok: "check", warn: "warning", bad: "error", unknown: "help" };
const QUESTION_ICON: Record<QuestionKey, string> = { watching: "play_circle", requesting: "bookmark", titles: "download", speed: "bolt" };

function checkedText(checkedAt: string): string {
  const minutes = Math.floor((Date.now() - Date.parse(checkedAt)) / 60_000);
  if (!(minutes >= 1)) return "Checked a few seconds ago";
  return minutes === 1 ? "Checked a minute ago" : `Checked ${minutes} minutes ago`;
}

export function SimpleStatusAnswers({ status, heading: Heading = "h2", headingId, onNavigate }: {
  status: SimpleStatus;
  heading?: "h1" | "h2";
  headingId?: string;
  onNavigate?: () => void;
}) {
  return (
    <div className="aerie-status">
      <Heading id={headingId} className="aerie-status-headline">{status.headline}</Heading>
      <p className="aerie-status-detail">{status.detail}</p>
      {status.link && (
        <Link href={status.link.href} className="aerie-status-link" onClick={onNavigate}>
          <span aria-hidden="true"><Icon name="play_arrow" size={20} /></span>
          {status.link.label}
        </Link>
      )}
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
              <span className="aerie-status-text">{a.text}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="aerie-status-checked" suppressHydrationWarning>{checkedText(status.checkedAt)}</p>
    </div>
  );
}
