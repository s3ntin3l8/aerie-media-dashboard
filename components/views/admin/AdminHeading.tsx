// An Admin page's large heading: title, one line of text, room for buttons.
import React from "react";

export function AdminHeading({ title, sub, children }: { title: string; sub: string; children?: React.ReactNode }) {
  return (
    <header className="aerie-admin-head">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {children && <div className="aerie-admin-actions">{children}</div>}
    </header>
  );
}
