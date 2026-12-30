// ============================================================
// AERIE — the problem reports' side of the job `requests` (server-only)
// People with `approvals` write hear of a new report; the reporter of
// an answer and of its closing. Nobody of their own doing. The first
// run only records.
//
// A comment doesn't change a report's `updatedAt` in Overseerr, so the
// texts are read when the state changes, and when a comment with the
// next number exists (they only go up); a couple of open reports are
// read each run besides.
// ============================================================
import "server-only";
import { NEW_FOR_MS } from "@/lib/background/requestNews/compare";
import { readPeople, type People } from "@/lib/background/requestNews/people";
import { REQUESTS_PAGE } from "@/lib/background/requestNews/recipients";
import { errorText } from "@/lib/background/scheduler";
import { answeredText, reportedText } from "@/lib/background/reportNews/texts";
import { atLeast } from "@/lib/auth/sections";
import { ensureDb } from "@/lib/db/bootstrap";
import {
  ISSUE_OPEN,
  ISSUE_RESOLVED,
  isGoneIssue,
  overseerrCommentExists,
  overseerrIssue,
  overseerrIssuePage,
  overseerrIssueTitleCached,
  type OverseerrIssue,
  type OverseerrIssueDetail,
} from "@/lib/integrations/clients/overseerr-issues";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { PENDING_MS, marks, stateKey, type AnswerMark, type StateMark } from "@/lib/issues/marks";
import { linkKey } from "@/lib/issues/replaceLink";
import { notify, type Notification } from "@/lib/notifications/send";

const LISTED = 100;
/** Reports whose texts are read in one run, and open ones that dropped out of the list. */
export const READS_PER_RUN = 25;
/** Open reports read each run whether or not anything points at them. */
const SWEEP = 2;
/** Comment numbers looked for past the highest seen: some may have been deleted. */
const PROBES = 3;
const DAY = 86_400_000;

interface ReportMemo {
  status: number;
  updatedAt?: string;
  /** The highest comment number read; missing while the texts were never read. */
  top?: number;
  /** When the texts were last read. */
  read: number;
  seen: number;
}

const idOf = (key: string) => Number(key.slice(2));
type State = ReturnType<typeof marks>;

/** For a report Overseerr no longer has: what was remembered, and who answered it. */
async function forget(state: State, id: number): Promise<void> {
  await state.delete(`r:${id}`);
  await state.delete(linkKey(id));
  for (const mark of (await state.entries(`a:${id}:`)).keys()) await state.delete(mark);
}

async function listReports(state: State, known: Map<string, ReportMemo>, signal: AbortSignal): Promise<OverseerrIssue[]> {
  const issues = await overseerrIssuePage({ filter: "all", sort: "added", take: LISTED });
  const listed = new Set(issues.map((i) => i.id));
  const older = [...known]
    .filter(([key, memo]) => !listed.has(idOf(key)) && memo.status === ISSUE_OPEN)
    .sort(([, a], [, b]) => a.seen - b.seen)
    .slice(0, READS_PER_RUN);
  for (const [key] of older) {
    signal.throwIfAborted();
    try {
      issues.push(await overseerrIssue(idOf(key)));
    } catch (e) {
      if (!isGoneIssue(e)) console.warn(`[background] "requests": report ${idOf(key)} not read: ${errorText(e)}`);
      else {
        await forget(state, idOf(key));
        known.delete(key);
      }
    }
  }
  return issues;
}

/** Whether a comment was added anywhere since the last run; returns when that was last seen. */
async function commentedSince(state: State, now: number): Promise<number> {
  const top = await state.get<number>("comment");
  if (top !== undefined) {
    for (let next = top + 1; next <= top + PROBES; next++) {
      if (!(await overseerrCommentExists(next))) continue;
      await state.set("comment", next);
      await state.set("hint", now);
      return now;
    }
  }
  return (await state.get<number>("hint")) ?? 0;
}

/** Whose texts to read now: what changed first, then what a new comment may belong to, then a few more. */
function chosen(issues: OverseerrIssue[], known: Map<string, ReportMemo>, first: boolean, hint: number, now: number): Set<number> {
  const memo = (i: OverseerrIssue) => known.get(`r:${i.id}`);
  const open = (i: OverseerrIssue) => i.status === ISSUE_OPEN;
  const oldestRead = (a: OverseerrIssue, b: OverseerrIssue) => (memo(a)?.read ?? 0) - (memo(b)?.read ?? 0);
  // The first run also reads the newest one, for the highest comment number.
  if (first) return new Set([...issues.slice(0, 1), ...issues.filter(open)].slice(0, READS_PER_RUN).map((i) => i.id));
  const changed = issues.filter((i) => {
    const m = memo(i);
    return !m || m.status !== i.status || m.updatedAt !== i.updatedAt;
  });
  const recent = (i: OverseerrIssue) => open(i) || now - Date.parse(i.updatedAt ?? "") < 7 * DAY;
  const commented = issues.filter((i) => recent(i) && (memo(i)?.read ?? 0) < hint).sort(oldestRead);
  const sweep = issues.filter(open).sort(oldestRead).slice(0, SWEEP);
  return new Set([...changed, ...commented, ...sweep].map((i) => i.id).filter((id, at, all) => all.indexOf(id) === at).slice(0, READS_PER_RUN));
}

interface Look {
  detail: OverseerrIssueDetail;
  memo: ReportMemo | undefined;
  next: ReportMemo;
  since: number;
  now: number;
  sent: AnswerMark[];
  closing: StateMark | undefined;
  /** As the list says it: the read of one report doesn't carry who changed it. */
  modifiedById: number | undefined;
}

/** Who closed it, for a report that was read on its own: only a list says. */
async function closerOf(id: number): Promise<number | undefined> {
  const closed = await overseerrIssuePage({ filter: "resolved", sort: "modified", take: LISTED });
  return closed.find((i) => i.id === id)?.modifiedById;
}

/** What this look at a report is worth telling, and to whom. */
async function messagesOf({ detail, memo, next, since, now, sent, closing, modifiedById }: Look, people: () => Promise<People>): Promise<Notification[]> {
  const made = Date.parse(detail.createdAt ?? "");
  const isNew = !memo && made > since && now - made < NEW_FOR_MS;
  const fresh = detail.comments
    .slice(1)
    .filter((c) => (memo?.top !== undefined ? c.id > memo.top : Date.parse(c.createdAt ?? "") > since));
  const resolved = next.status === ISSUE_RESOLVED;
  const closed = resolved && (memo ? memo.status !== ISSUE_RESOLVED : isNew);
  const announce = isNew && !resolved;
  if (!announce && !closed && fresh.length === 0) return [];

  const everyone = await people();
  const reporter = everyone.of(detail.authorId);
  const answers = fresh.filter((c) => {
    const mark = sent.find((m) => m.message === c.message);
    return mark ? mark.by !== reporter?.id : c.authorId !== detail.authorId;
  });
  let ownClose = false;
  if (closing?.to === "resolved") ownClose = closing.by === reporter?.id;
  else if (closed && reporter) {
    const closer = modifiedById ?? (await closerOf(detail.id));
    ownClose = closer !== undefined && closer === detail.authorId;
  }
  const told = Boolean(reporter) && (answers.length > 0 || (closed && !ownClose));
  const authors = new Set(everyone.maybe(detail.authorId));
  const deciders = announce ? everyone.all.filter((u) => atLeast(u.levels, "approvals", "write") && !authors.has(u.id)).map((u) => u.id) : [];
  if (!told && deciders.length === 0) return [];

  // A title Overseerr no longer has is still worth telling about.
  // Overseerr answers 500 for a title TMDB can't resolve, every time.
  const known = detail.tmdbId ? await overseerrIssueTitleCached(detail.tmdbId, detail.kind).catch(() => null) : null;
  const title = known?.title || (detail.kind === "series" ? "a series" : "a movie");
  const messages: Notification[] = [];
  if (deciders.length > 0) {
    const name = reporter?.name ?? detail.authorName;
    messages.push({ userIds: deciders, kind: "approvals", url: `/requests?report=${detail.id}`, ...reportedText(name, title, detail, detail.comments[0]?.message ?? "") });
  }
  if (told) {
    messages.push({ userIds: [reporter!.id], kind: "requests", url: REQUESTS_PAGE, ...answeredText(title, answers.at(-1)?.message, closed && !ownClose) });
  }
  return messages;
}

/** notify() throws only before anything was sent: after the first message, a failure is only logged. */
async function sendAll([first, ...rest]: Notification[]): Promise<void> {
  await notify(first);
  for (const message of rest) {
    await notify(message).catch((e) => console.warn(`[background] "requests": a report's message not sent: ${errorText(e)}`));
  }
}

export async function reportNews(signal: AbortSignal): Promise<void> {
  await ensureDb();
  const configs = await getServiceConfigs();
  if (!configs.some((c) => c.id === "overseerr" && c.active) || (await getServiceSecret("overseerr")) == null) return;

  const state = marks(signal);
  const since = await state.get<number>("init");
  const known = await state.entries<ReportMemo>("r:");
  // Can't be reached: throws, and nothing changes.
  const issues = await listReports(state, known, signal);
  const now = Date.now();
  // Without any report there is nothing a comment could belong to.
  const hint = issues.length > 0 ? await commentedSince(state, now) : 0;
  const wanted = chosen(issues, known, since === undefined, hint, now);

  let found: Promise<People> | undefined;
  const people = () => (found ??= readPeople());
  const sentMarks = await state.entries<AnswerMark>("a:");
  let top = (await state.get<number>("comment")) ?? 0;

  for (const issue of issues) {
    signal.throwIfAborted();
    const key = `r:${issue.id}`;
    const memo = known.get(key);
    try {
      if (!wanted.has(issue.id)) {
        // The first run records every report, read or not. Later an unread one waits for the next run.
        if (since === undefined) await state.set(key, { status: issue.status, updatedAt: issue.updatedAt, read: 0, seen: now } satisfies ReportMemo);
        else if (memo && now - memo.seen > DAY) await state.set(key, { ...memo, seen: now });
        continue;
      }
      // Read before the report, so a change made since is met with its mark next time.
      const closing = await state.get<StateMark>(stateKey(issue.id));
      const detail = await overseerrIssue(issue.id);
      const highest = detail.comments.reduce((n, c) => Math.max(n, c.id), 0);
      top = Math.max(top, highest);
      const next: ReportMemo = { status: detail.status, updatedAt: detail.updatedAt, top: highest, read: now, seen: now };
      const sent = [...sentMarks].flatMap(([k, mark]) => (k.startsWith(`a:${issue.id}:`) ? [mark] : []));
      // An answer whose closing is still on its way: told together, next run.
      const halfway = closing?.to === "resolved" && detail.status === ISSUE_OPEN && now - closing.at < PENDING_MS;
      if (halfway && memo && highest > (memo.top ?? 0)) continue;
      // Closed, here or in Overseerr: its download no longer matters.
      if (detail.status === ISSUE_RESOLVED) await state.delete(linkKey(detail.id));
      const messages = since === undefined ? [] : await messagesOf({ detail, memo, next, since, now, sent, closing, modifiedById: issue.modifiedById }, people);
      if (messages.length > 0) await state.once(key, next, () => sendAll(messages));
      else await state.set(key, next);
      const happened = closing && memo && memo.status !== detail.status;
      if (closing && (happened || now - closing.at >= PENDING_MS)) await state.delete(stateKey(issue.id));
    } catch (e) {
      // Not recorded: the next run finds the same news.
      signal.throwIfAborted();
      console.warn(`[background] "requests": report ${issue.id} not reported: ${errorText(e)}`);
    }
  }

  // Not listed for a month: forgotten. Answer marks go only with a report that is really gone: a
  // report can be listed for as long as it exists, and without its mark an answer sent with the key
  // would look like its owner's.
  const listed = new Set(issues.map((i) => `r:${i.id}`));
  for (const [key, memo] of known) {
    if (listed.has(key) || now - memo.seen < NEW_FOR_MS) continue;
    signal.throwIfAborted();
    try {
      await overseerrIssue(idOf(key));
      await state.delete(key);
    } catch (e) {
      // Not answered: asked again next run.
      if (isGoneIssue(e)) await forget(state, idOf(key));
    }
  }

  if (top > ((await state.get<number>("comment")) ?? -1)) await state.set("comment", top);
  if (since === undefined) await state.set("init", now);
}
