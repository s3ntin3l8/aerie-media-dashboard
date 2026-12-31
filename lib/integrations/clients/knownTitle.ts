// ============================================================
// AERIE — a title's name, if something here has already read it (server-only)
// For the operation log: it never asks Overseerr, so it can't delay or fail
// the action being recorded.
// ============================================================
import "server-only";
import { peekEnrichedTitle } from "./overseerr";
import { peekIssueTitle } from "./overseerr-issues";
import type { MediaKind } from "@/lib/types";

export function knownTitle(kind: MediaKind, tmdbId: number | undefined): string | undefined {
  if (!tmdbId) return undefined;
  return peekEnrichedTitle(kind === "series" ? "tv" : "movie", tmdbId) ?? peekIssueTitle(tmdbId, kind);
}
