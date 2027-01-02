// ============================================================
// AERIE — the signed-in person's own requests (server-only)
// Whose they are comes from the session, never from the caller.
// ============================================================
import "server-only";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { overseerrFillDetails, overseerrRequests, overseerrUserQuota } from "@/lib/integrations/clients";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { hiddenServices, neutralArtwork, withoutHiddenLinks } from "@/lib/data/redact";
import { getDownloads } from "@/lib/media/downloads";
import { overseerrRequestsOf } from "@/lib/integrations/clients/overseerr-requests";
import { REQUEST_WINDOW } from "@/lib/integrations/clients/overseerr";
import { movieFacts, seriesFacts } from "@/lib/media/requestFacts";
import { episodeSharpness } from "@/lib/media/requestQuality";
import { tmdbSeries, withSeriesIds } from "@/lib/media/seriesIds";
import { atLeast } from "@/lib/auth/sections";
import { myRequestList, seriesToRead, type Decision } from "@/lib/media/requestStatus";
import type { MyRequests, RequestAllowance } from "@/lib/media/requestStatusTypes";
import type { AppUser } from "@/lib/types";

const orNull = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

async function decisionsFor(ids: number[]): Promise<Map<number, Decision>> {
  if (ids.length === 0) return new Map();
  try {
    await ensureDb();
    const table = schema.requestDecisions;
    // Who decided stays here.
    const rows = await db
      .select({ requestId: table.requestId, decision: table.decision, reason: table.reason, at: table.at })
      .from(table)
      .where(inArray(table.requestId, ids));
    return new Map(rows.map((row) => [row.requestId, row]));
  } catch {
    return new Map();
  }
}

async function allowanceOf(userId: number): Promise<RequestAllowance | undefined> {
  const quota = await orNull(overseerrUserQuota(userId));
  if (!quota) return undefined;
  const { movie, tv } = quota;
  const left: RequestAllowance = {
    ...(movie.limit ? { movies: Math.max(0, movie.remaining ?? movie.limit - movie.used) } : {}),
    ...(tv.limit ? { seasons: Math.max(0, tv.remaining ?? tv.limit - tv.used) } : {}),
    days: movie.days ?? tv.days,
  };
  return left.movies == null && left.seasons == null ? undefined : left;
}

export async function getMyRequests(user: AppUser): Promise<MyRequests> {
  const empty: MyRequests = { items: [], ok: true, linked: true };
  if ((await getServiceSecret("overseerr")) == null) return empty;
  const account = await resolveOverseerrUserId(user);
  // A failed lookup could leave an e-mail match standing in for a link to someone else.
  if (account.failed) return { ...empty, ok: false };
  if (!account.id) return { ...empty, linked: false };

  const all = await orNull(overseerrRequests());
  if (!all) return { ...empty, ok: false };
  const newest = all.filter((r) => r.user === String(account.id));
  // Older than the list reaches, a request that isn't settled must still show here.
  const older = all.length >= REQUEST_WINDOW ? ((await orNull(overseerrRequestsOf(account.id))) ?? []) : [];
  const own = [...newest, ...older.filter((o) => !newest.some((r) => r.id === o.id))];
  // Without the titles the list is still worth showing.
  const mine = await overseerrFillDetails(own).catch(() => own);

  const [movies, series, downloads, decisions, left] = await Promise.all([
    orNull(movieFacts()),
    orNull(seriesFacts()),
    orNull(getDownloads()),
    decisionsFor(mine.map((r) => Number(r.id.replace(/^os-/, "")))),
    allowanceOf(account.id),
  ]);
  const facts = { movies, series, downloads };
  const now = Date.now();
  let listed = myRequestList(mine, facts, decisions, now);
  // Which series to ask about is only known once it is clear what is here.
  const ids = seriesToRead(mine, listed, series);
  if (ids.length > 0) listed = myRequestList(mine, { ...facts, files: await episodeSharpness(ids) }, decisions, now);
  const items = atLeast(user.levels, "library", "read") ? await withSeriesIds(listed, tmdbSeries) : listed;
  const result: MyRequests = { ...empty, items, left };
  if (user.role === "admin") return result;

  const [sees, configs] = await Promise.all([getServiceAccess(user), getServiceConfigs()]);
  const hidden = hiddenServices(configs, sees);
  return neutralArtwork({ ...result, items: items.map((item) => withoutHiddenLinks(item, hidden)) });
}
