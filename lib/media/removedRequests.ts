// ============================================================
// AERIE — requests of titles removed through Aerie (server-only)
// Overseerr deletes a title's requests with its media entry, so
// what "Earlier" shows of them is stored here first.
// ============================================================
import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { safeErrorText } from "@/lib/admin/operations";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { nameOnly } from "@/lib/data/scrub";
import { logText } from "@/lib/logText";
import type { RemovedRequestRow } from "@/lib/db/schema";
import type { MediaRequest } from "@/lib/types";

/** What Overseerr answers for a movie or a series, as far as removal reads it. */
export interface MediaEntry {
  title?: string;
  name?: string;
  releaseDate?: string;
  firstAirDate?: string;
  externalIds?: { tvdbId?: number };
  mediaInfo?: {
    id?: number;
    tvdbId?: number;
    requests?: {
      id: number;
      createdAt?: string;
      seasons?: { seasonNumber: number }[];
      requestedBy?: { id: number; displayName?: string; plexUsername?: string; email?: string } | null;
    }[];
  };
}

/** Store the title's requests and give their numbers. A failure is only logged: the removal goes on. */
export async function keepRemovedRequests(kind: "movie" | "series", tmdbId: number, title: string, entry: MediaEntry): Promise<number[]> {
  try {
    const requests = entry.mediaInfo?.requests;
    if (!requests) throw new Error("the media entry says nothing about its requests");
    if (requests.length === 0) return [];
    const date = entry.releaseDate || entry.firstAirDate;
    const removedAt = new Date();
    const rows = requests.map((r) => {
      const who = r.requestedBy;
      const seasons = r.seasons?.map((s) => s.seasonNumber).filter((n) => n > 0);
      const asked = Date.parse(r.createdAt ?? "");
      return {
        requestId: r.id,
        kind,
        tmdbId,
        title: entry.title || entry.name || title,
        year: date ? Number(date.slice(0, 4)) || null : null,
        seasons: seasons?.length ? seasons : null,
        userId: who?.id ?? null,
        userName: nameOnly(who?.displayName || who?.plexUsername || who?.email) || null,
        askedAt: Number.isNaN(asked) ? null : new Date(asked),
        removedAt,
      };
    });
    const ids = rows.map((r) => r.requestId);
    await ensureDb();
    // A rebuilt request system may give a number again: the newer one stands.
    await db.batch([
      db.delete(schema.removedRequests).where(inArray(schema.removedRequests.requestId, ids)),
      db.insert(schema.removedRequests).values(rows),
    ]);
    return ids;
  } catch (e) {
    console.warn(`[remove] requests not kept: ${logText(safeErrorText(e))}`);
    return [];
  }
}

export async function dropRemovedRequests(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    await db.delete(schema.removedRequests).where(inArray(schema.removedRequests.requestId, ids));
  } catch (e) {
    console.warn(`[remove] kept requests not taken back: ${logText(safeErrorText(e))}`);
  }
}

function asRequest(row: RemovedRequestRow): MediaRequest {
  return {
    id: `os-${row.requestId}`,
    title: row.title,
    kind: row.kind,
    year: row.year ?? 0,
    user: String(row.userId ?? "unknown"),
    // Neither is read of a removed one.
    status: "approved",
    requested: "",
    requesterName: row.userName ?? undefined,
    seasons: row.seasons ?? undefined,
    createdAt: row.askedAt?.toISOString(),
    tmdbId: row.tmdbId,
  };
}

/** The stored requests, newest asked first; only that person's when `userId` is given. */
export async function removedRequestsOf(userId?: number): Promise<MediaRequest[]> {
  try {
    await ensureDb();
    const table = schema.removedRequests;
    const rows = await db
      .select()
      .from(table)
      .where(userId === undefined ? undefined : eq(table.userId, userId))
      .orderBy(desc(table.askedAt), desc(table.requestId));
    return rows.map(asRequest);
  } catch (e) {
    console.warn(`[requests] removed ones not read: ${logText(safeErrorText(e))}`);
    return [];
  }
}
