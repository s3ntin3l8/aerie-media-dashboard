"use client";
// What one report says: what was wrong, where it stands and the answers. Plain text only.
import React from "react";
import { episodeText, problemOfIssueType, PROBLEMS, reportStateText, type ProblemReport } from "@/lib/issues/types";

export function ReportEntry({ report: r }: { report: ProblemReport }) {
  const problem = PROBLEMS.find((p) => p.type === r.type) ?? problemOfIssueType(4);
  const where = episodeText(r);
  return (
    <div className="report-entry">
      <p className="report-what">{[problem.label, where].filter(Boolean).join(" · ")}</p>
      <p className={`report-state report-state--${r.state}`}>{reportStateText(r)}</p>
      {(r.note || r.answers.length > 0) && (
        <ul className="report-thread">
          {r.note && (
            <li>
              <strong>You</strong><span>{r.note}</span>
            </li>
          )}
          {r.answers.map((a, i) => (
            <li key={i}>
              <strong>{a.who === "you" ? "You" : "Answer"}</strong><span>{a.message}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
