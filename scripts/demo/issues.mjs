/**
 * The demo's problem reports, as Overseerr keeps them: a few old ones by the admin and the friend,
 * and any made while the demo runs (in memory), with their answers and state. Titles and people
 * come from ./catalog.mjs.
 */
import { ADMIN, FRIEND, titleById, tvdbIdOf, userById } from "./catalog.mjs";

const HOUR = 3_600_000;
/** Overseerr's own media id, as the demo's requests carry it. */
export const mediaIdOf = (tmdbId) => tmdbId - 9000;

/** Newest first. `status`: 1 open, 2 resolved; `issueType`: 1 video, 2 audio, 3 subtitles, 4 other. */
const SEEDED = [
  {
    id: 21, tmdbId: 9206, userId: ADMIN.id, issueType: 3, status: 1, season: 1, episode: 2, ageHours: 20,
    comments: [
      [ADMIN.id, "The subtitles run a few seconds late."],
      [2, "A better file is on its way."],
    ],
  },
  { id: 20, tmdbId: 9101, userId: FRIEND.id, issueType: 2, status: 1, season: 0, episode: 0, ageHours: 30, comments: [[FRIEND.id, "It is only in Italian for me."]] },
  {
    id: 19, tmdbId: 9102, userId: ADMIN.id, issueType: 1, status: 2, season: 0, episode: 0, ageHours: 90,
    comments: [
      [ADMIN.id, "The picture stutters after half an hour."],
      [2, "Replaced it, have another look."],
    ],
  },
];

/** Like Overseerr, the demo refuses a list asked with a parameter its API description doesn't have. */
export const BAD_QUERY = Symbol("bad query");
const LIST_PARAMS = ["take", "skip", "sort", "filter", "requestedBy"];

export function createIssues() {
  /** Reports made while the demo runs, newest first. */
  const made = [];
  let nextId = 100;
  /** Answers and state changes made while the demo runs, by report number. */
  const changes = new Map();
  // Past the seeded and made reports' own comments (r.id * 10).
  let nextComment = 100_000;
  const changeOf = (id) => changes.get(id) ?? changes.set(id, { comments: [] }).get(id);

  const person = (id) => ({ id, displayName: userById(id)?.name });
  const answer = (r, now, comments) => {
    const t = titleById(r.tmdbId);
    const at = new Date(now - r.ageHours * HOUR).toISOString();
    const change = changes.get(r.id);
    return {
      id: r.id,
      issueType: r.issueType,
      status: change?.status ?? r.status,
      problemSeason: r.season,
      problemEpisode: r.episode,
      createdAt: at,
      updatedAt: change?.at ?? at,
      createdBy: person(r.userId),
      media: { id: mediaIdOf(r.tmdbId), tmdbId: r.tmdbId, mediaType: t.type, ...(t.type === "tv" ? { tvdbId: tvdbIdOf(t.tmdbId) } : {}) },
      ...(change?.by ? { modifiedBy: person(change.by) } : {}),
      ...(comments
        ? {
            comments: [
              ...r.comments.map(([userId, message], i) => ({ id: r.id * 10 + i, message, user: person(userId), createdAt: at })),
              ...(change?.comments ?? []),
            ],
          }
        : {}),
    };
  };

  return {
    /** The reads of reports, POST issue, and answering, closing and opening one; else undefined. */
    async handle(req, path, q, asUser, now) {
      const all = () => [...made, ...SEEDED];
      const change = /^issue\/(\d+)\/(comment|resolved|open)$/.exec(path);
      if (change && req.method === "POST") {
        const report = all().find((r) => r.id === Number(change[1]));
        if (!report) return undefined;
        const userId = Number(asUser) || ADMIN.id;
        const at = new Date(now).toISOString();
        if (change[2] === "comment") {
          let raw = "";
          for await (const chunk of req) raw += chunk;
          changeOf(report.id).comments.push({ id: nextComment++, message: JSON.parse(raw || "{}").message, user: person(userId), createdAt: at });
        } else {
          Object.assign(changeOf(report.id), { status: change[2] === "open" ? 1 : 2, by: userId, at });
        }
        return answer(report, now, true);
      }
      if (path === "issue" && req.method === "POST") {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const input = JSON.parse(raw || "{}");
        const userId = Number(asUser) || ADMIN.id;
        const report = {
          id: nextId++,
          tmdbId: Number(input.mediaId) + 9000,
          userId,
          issueType: input.issueType,
          status: 1,
          season: input.problemSeason ?? 0,
          episode: input.problemEpisode ?? 0,
          ageHours: 0,
          comments: [[userId, input.message]],
        };
        made.unshift(report);
        return answer(report, now, true);
      }
      if (path === "issue") {
        if ([...q.keys()].some((k) => !LIST_PARAMS.includes(k))) return BAD_QUERY;
        const filter = q.get("filter");
        const statusOf = (r) => changes.get(r.id)?.status ?? r.status;
        const found = all().filter((r) => (filter === "open" ? statusOf(r) === 1 : filter === "resolved" ? statusOf(r) === 2 : true));
        const skip = Number(q.get("skip") ?? 0);
        const take = Number(q.get("take") ?? 10);
        return { pageInfo: { results: found.length }, results: found.slice(skip, skip + take).map((r) => answer(r, now, false)) };
      }
      const one = /^issue\/(\d+)$/.exec(path);
      const report = one && all().find((r) => r.id === Number(one[1]));
      return report ? answer(report, now, true) : undefined;
    },
  };
}
