"use client";
// ============================================================
// AERIE — a link from a page into an app, with a way back
// ============================================================
import React from "react";
import Link from "next/link";
import { isPlainClick, rememberApp } from "@/components/portal/useOpenApp";
import { appHref } from "@/lib/embed/origin";

type Props = Omit<React.ComponentProps<typeof Link>, "href" | "id"> & {
  app: string;
  /** A path inside the app. */
  at?: string;
  /** The name of the page this link is on, for "Back to …". */
  from?: string;
};

export function AppLink({ app, at, from, onClick, children, ...link }: Props) {
  return (
    <Link
      {...link}
      href={appHref(app, at)}
      onClick={(e) => {
        onClick?.(e);
        if (isPlainClick(e)) rememberApp(app, from);
      }}
    >
      {children}
    </Link>
  );
}
