"use client";
// The scrolling body every Admin page shares. It doesn't add the row of parts itself, because
// pages below an address have a link back instead.
import React from "react";
import "@/styles/admin.css";

/** Modals and toasts can be children too: they are fixed, so they take no room. */
export function AdminFrame({ children }: { children: React.ReactNode }) {
  return (
    <section className="aerie-admin">
      <div className="aerie-admin-scroll custom-scrollbar">
        <div className="aerie-page-pad aerie-page-pad--readable aerie-admin-body">{children}</div>
      </div>
    </section>
  );
}
