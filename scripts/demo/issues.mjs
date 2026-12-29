/**
 * The demo's problem reports, as Overseerr keeps them: a few old ones by the admin and the friend,
 * and any made while the demo runs (in memory). Titles and people come from ./catalog.mjs.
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

export function createIssues() {
  /** Reports made while the demo runs, newest first. */
  const made = [];
  let nextId = 100;

  const person = (id) => ({ id, displayName: userById(id)?.name });
  const answer = (r, now, comments) => {
    const t = titleById(r.tmdbId);
    const at = new Date(now - r.ageHours * HOUR).toISOString();
    return {
      id: r.id,
      issueType: r.issueType,
      status: r.status,
      problemSeason: r.season,
      problemEpisode: r.episode,
      createdAt: at,
      updatedAt: at,
      createdBy: person(r.userId),
      media: { id: mediaIdOf(r.tmdbId), tmdbId: r.tmdbId, mediaType: t.type, ...(t.type === "tv" ? { tvdbId: tvdbIdOf(t.tmdbId) } : {}) },
      ...(comments ? { comments: r.comments.map(([userId, message], i) => ({ id: r.id * 10 + i, message, user: person(userId), createdAt: at })) } : {}),
    };
  };

  return {
    /** GET issue, GET issue/{id} and POST issue; undefined for anything else. */
    async handle(req, path, q, asUser, now) {
      const all = () => [...made, ...SEEDED];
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
        const filter = q.get("filter");
        const by = q.get("createdBy");
        const found = all().filter((r) => (filter === "open" ? r.status === 1 : filter === "resolved" ? r.status === 2 : true) && (!by || r.userId === Number(by)));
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
