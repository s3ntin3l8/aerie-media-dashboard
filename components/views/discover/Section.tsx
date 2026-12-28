import React from "react";

/** A headed part of the start page. Callers leave it out when it has nothing. */
export function Section({ id, title, action, children }: { id: string; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="disc-section" aria-labelledby={`disc-${id}`}>
      <div className="disc-section-head">
        <h2 id={`disc-${id}`}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
