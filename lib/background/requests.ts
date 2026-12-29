// ============================================================
// AERIE — job `requests`: tell people about their requests (server-only)
// (1) read Overseerr and compare with what is remembered,
// (2) decide who hears of it, (3) write it. Without an answer from
// Overseerr nothing changes. The first run only records.
// Problem reports are the job's other half (./reportNews/).
// ============================================================
import "server-only";
import { eq } from "drizzle-orm";
import { changed, isOpen, memoOf, NEW_FOR_MS, newsOf, type RequestMemo, type RequestNews } from "@/lib/background/requestNews/compare";
import { readPeople, type People } from "@/lib/background/requestNews/people";
import { approvers, asker, readyUrl, REQUESTS_PAGE, type Decided } from "@/lib/background/requestNews/recipients";
import { newEpisodes } from "@/lib/background/requestNews/series";
import { approvedText, askedText, declinedText, readyText } from "@/lib/background/requestNews/texts";
import { errorText, type Job } from "@/lib/background/scheduler";
import { jobState } from "@/lib/background/state";
import { reportNews } from "@/lib/background/reportNews";
import { pruneFollows } from "@/lib/follows/prune";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { overseerrRawRequest, overseerrRecentRequests, type RawRequest } from "@/lib/integrations/clients/overseerr-requests";
import { overseerrTitle } from "@/lib/integrations/clients/overseerr-title";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { notify, type Notification } from "@/lib/notifications/send";

/** Open requests that dropped out of the newest ones, read one by one, per run. */
export const OLDER_PER_RUN = 25;

const idOf = (key: string) => Number(key.slice(2));

async function decisionOf(id: number): Promise<Decided | undefined> {
  const [row] = await db.select().from(schema.requestDecisions).where(eq(schema.requestDecisions.requestId, id));
  return row;
}

/** The message a piece of news becomes; undefined when nobody is to hear it. */
async function message(news: RequestNews, id: number, memo: RequestMemo, raw: RawRequest, people: People): Promise<Notification | undefined> {
  if (!memo.tmdbId) return undefined;
  const decided = news === "approved" || news === "declined" ? await decisionOf(id) : undefined;
  let userIds: string[];
  if (news === "asked") userIds = approvers(memo, people);
  else {
    // "Ready" is told even to someone who approved their own request.
    const userId = news === "ready" ? people.of(memo.by)?.id : asker(memo, people, decided, raw.modifiedBy?.id);
    userIds = userId ? [userId] : [];
  }
  if (userIds.length === 0) return undefined;

  const { title } = await overseerrTitle(memo.tmdbId, memo.type === "tv" ? "series" : "movie");
  const seasons = memo.type === "tv" ? memo.seasons : [];
  if (news === "asked") {
    const name = people.of(memo.by)?.name ?? memo.byName;
    return { userIds, kind: "approvals", url: `/requests?request=os-${id}`, ...askedText(name, title, seasons) };
  }
  if (news === "ready") {
    const url = readyUrl(memo, userIds[0], people);
    return { userIds, kind: "requests", url, ...readyText(title, memo.created, Date.now(), url !== REQUESTS_PAGE) };
  }
  const text = news === "approved" ? approvedText(title, seasons) : declinedText(title, decided?.decision === "declined" ? decided.reason : null);
  return { userIds, kind: "requests", url: REQUESTS_PAGE, ...text };
}

/** The newest requests, and some of the open ones that are older. `gone` no longer exist. */
async function read(known: Map<string, RequestMemo>, signal: AbortSignal): Promise<{ requests: RawRequest[]; gone: string[] }> {
  const requests = await overseerrRecentRequests();
  const listed = new Set(requests.map((r) => r.id));
  const older = [...known]
    .filter(([key, memo]) => !listed.has(idOf(key)) && isOpen(memo))
    .sort(([, a], [, b]) => a.seen - b.seen)
    .slice(0, OLDER_PER_RUN);
  const gone: string[] = [];
  for (const [key] of older) {
    signal.throwIfAborted();
    try {
      const one = await overseerrRawRequest(idOf(key));
      if (one) requests.push(one);
      else gone.push(key);
    } catch (e) {
      console.warn(`[background] "requests": request ${idOf(key)} not read: ${errorText(e)}`);
    }
  }
  return { requests, gone };
}

async function requestNews(signal: AbortSignal): Promise<void> {
  await ensureDb();
  const state = jobState("requests", signal);
  // Also without Overseerr: it needs none.
  await pruneFollows(state, signal);
  const configs = await getServiceConfigs();
  if (!configs.some((c) => c.id === "overseerr" && c.active) || (await getServiceSecret("overseerr")) == null) return;

  const since = await state.get<number>("init");
  const known = await state.entries<RequestMemo>("r:");
  // Can't be reached: throws, and nothing changes.
  const { requests, gone } = await read(known, signal);
  const now = Date.now();

  let found: Promise<People> | undefined;
  const people = () => (found ??= readPeople());
  const after = new Map(known);

  for (const raw of requests) {
    const key = `r:${raw.id}`;
    const before = known.get(key);
    const memo = memoOf(raw, before, now);
    const news = newsOf(before, memo, since, now);
    try {
      const send = news ? await message(news, raw.id, memo, raw, await people()) : undefined;
      if (send) await state.once(key, memo, () => notify(send));
      else if (changed(before, memo)) await state.set(key, memo);
      after.set(key, memo);
    } catch (e) {
      // Not recorded: the next run finds the same news.
      signal.throwIfAborted();
      console.warn(`[background] "requests": request ${raw.id} not reported: ${errorText(e)}`);
    }
  }

  // Deleted, or not read for a month: forgotten.
  const listed = new Set(requests.map((r) => `r:${r.id}`));
  for (const [key, memo] of known) {
    if (listed.has(key) || (!gone.includes(key) && now - memo.seen < NEW_FOR_MS)) continue;
    await state.delete(key);
    after.delete(key);
  }

  if (since === undefined) await state.set("init", now);
  await newEpisodes({ state, requests: after.values(), people, since: since ?? now, signal });
}

/** Requests, then problem reports: one failing doesn't stop the other. */
async function run(signal: AbortSignal): Promise<void> {
  const failed: unknown[] = [];
  for (const part of [requestNews, reportNews]) {
    signal.throwIfAborted();
    try {
      await part(signal);
    } catch (e) {
      failed.push(e);
    }
  }
  if (failed.length > 0) throw failed[0];
}

export const requestsJob: Job = { name: "requests", run };
