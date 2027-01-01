"use client";
// ============================================================
// AERIE — a title's name, as a link to its page
// Only for people with `library` read, and only when the title has
// an id; otherwise the text stays as it is. In a list row the link
// covers the whole row (styles/title-link.css), under its buttons,
// so nothing is nested and the target is large. It remembers where
// it was used, so the title page's "Back" leads there.
// ============================================================
import React from "react";
import Link from "next/link";
import { usePortal } from "@/components/portal/PortalProvider";
import { isPlainClick, rememberTitle } from "@/components/portal/useOpenApp";
import { rememberKnown } from "@/components/title/known";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import { titleHref } from "@/lib/media/titleHref";
import type { MediaKind } from "@/lib/types";

export function TitleLink({
  kind,
  tmdbId,
  tvdbId,
  art,
  children,
}: {
  kind: MediaKind;
  tmdbId?: number;
  tvdbId?: number;
  /** the list's poster, shown on the title page until that is read */
  art?: string;
  children: React.ReactNode;
}) {
  const { levels = NO_LEVELS } = usePortal();
  const href = atLeast(levels, "library", "read") ? titleHref({ kind, tmdbId, tvdbId }) : undefined;
  return href ? (
    <Link href={href} className="title-link" prefetch={false} onClick={(e) => {
      if (!isPlainClick(e)) return;
      rememberTitle(href);
      rememberKnown(href, { name: typeof children === "string" ? children : undefined, poster: art });
    }}>
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
}
