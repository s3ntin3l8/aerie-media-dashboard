"use client";
// "Your reports" on the Requests page. Nothing is shown to someone who never reported anything.
import React from "react";
import { ReportEntry } from "@/components/issues/ReportEntry";
import { TitleLink } from "@/components/title/TitleLink";
import { Cover } from "@/components/views/discover/Cover";
import type { MyReports } from "@/lib/issues/types";
import "@/styles/reports.css";

export function YourReports({ data }: { data: MyReports | null }) {
  if (!data || (data.ok && data.reports.length === 0)) return null;
  return (
    <section className="myreq-group" aria-labelledby="myreq-reports">
      <h2 id="myreq-reports" className="report-heading">Your reports</h2>
      {!data.ok && data.reports.length === 0 && <p className="myreq-note">Your reports can’t be read right now.</p>}
      <ul>
        {data.reports.map((r) => (
          <li key={r.id} className="myreq-row report-row">
            <Cover art={r.art} kind={r.kind} />
            <div className="myreq-body">
              <h3>
                <TitleLink kind={r.kind} tmdbId={r.tmdbId} tvdbId={r.tvdbId}>{r.title}</TitleLink>
              </h3>
              <ReportEntry report={r} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
