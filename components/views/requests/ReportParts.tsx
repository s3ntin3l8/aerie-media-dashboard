"use client";
// What the list and the phone's page both show of a report.
import React from "react";
import { Avatar } from "@/components/primitives";
import { problemOfIssueType, PROBLEMS, type InboxReport } from "@/lib/issues/types";
import { askedAgo } from "@/lib/requests/waitingTypes";
import "@/styles/reports.css";

const pad = (n: number) => String(n).padStart(2, "0");

/** "S02E03", "S01, all episodes", or nothing. */
export function whereText(r: Pick<InboxReport, "season" | "episode">): string {
  if (!r.season) return "";
  return r.episode ? `S${pad(r.season)}E${pad(r.episode)}` : `S${pad(r.season)}, all episodes`;
}

export const problemLabel = (r: InboxReport) => (PROBLEMS.find((p) => p.type === r.type) ?? problemOfIssueType(4)).label;

export function Reporter({ report: r }: { report: InboxReport }) {
  const ago = askedAgo(r.sentAt);
  return (
    <div className="inbox-asker">
      <Avatar name={r.reporterName} size={22} />
      <span>{r.reporterName}</span>
      {ago && <span>{ago}</span>}
      {r.state === "resolved" && <span className="inbox-closed">Closed</span>}
    </div>
  );
}

/** What the file shows is said first; else the kind of report. Then the person's own words. */
export function Complaint({ report: r }: { report: InboxReport }) {
  return (
    <p className="inbox-complaint">
      <strong>{r.finding ?? problemLabel(r)}.</strong> {r.note && <span>“{r.note}”</span>}
    </p>
  );
}

export function Answers({ report: r }: { report: InboxReport }) {
  if (r.answers.length === 0) return null;
  return (
    <ul className="report-thread">
      {r.answers.map((a, i) => (
        <li key={i}>
          <strong>{a.who === "you" ? "You" : a.who === "reporter" ? r.reporterName : "Answer"}</strong>
          <span>{a.message}</span>
        </li>
      ))}
    </ul>
  );
}
