/**
 * Asking for titles in a running demo: the seasons Overseerr reports and the requests made while it
 * runs (in memory only, so no screenshot changes). The Paper Harbour has some seasons here and some
 * already asked for. The demo admin's requests are approved at once, anyone else's wait for an OK,
 * which can be given or refused.
 */
import { titleById } from "./catalog.mjs";

/** Seasons per series; any other has two. */
const SEASONS = { 9208: [12, 12, 10, 10, 10, 10, 8, 8, 8, 8, 6] };
/** What is already there of a series: season number → Overseerr media status (5 here, 2 asked for). */
const SEASON_STATUS = { 9208: { 2: 5, 3: 2 } };

/**
 * @typedef {{ id: number, tmdbId: number, userId: number, status: number, ageHours: number, mediaStatus?: number, seasons?: number[] }} CatalogueRequest
 * @param {{ adminId: number, requests: CatalogueRequest[], older?: CatalogueRequest[] }} demo `older` are
 *   the catalogue requests only some lists hold; they are decided and removed like the others.
 */
export function createRequesting({ adminId, requests, older = [] }) {
  /** Requests made while the demo runs, newest first. */
  const made = [];
  /** Catalogue requests decided while the demo runs: id → Overseerr status. */
  const decided = new Map();
  const current = (r) => (decided.has(r.id) ? { ...r, status: decided.get(r.id) } : r);
  /** Catalogue requests removed while the demo runs. */
  const removed = new Set();
  /** @param {CatalogueRequest[]} list */
  const listed = (list) => list.filter((r) => !removed.has(r.id)).map(current);
  const find = (id) => [...requests, ...older].find((r) => r.id === id && !removed.has(r.id));
  let nextId = Math.max(...requests.map((r) => r.id)) + 100;

  const body = async (req) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    return JSON.parse(raw || "{}");
  };
  const seasonsOf = (r) => (r.seasons ?? []).map((seasonNumber) => ({ seasonNumber }));
  const asRequest = (r) => ({
    id: r.id,
    type: r.type,
    status: r.status,
    createdAt: r.createdAt,
    seasons: seasonsOf(r),
    media: { status: r.mediaStatus ?? 2, tmdbId: r.tmdbId, mediaType: r.type },
    requestedBy: { id: r.userId, email: r.email },
  });

  /** A catalogue request, as read before changing it. Only a decision about it is kept. */
  function fromCatalogue(id, users) {
    const found = find(id);
    if (!found) return undefined;
    const r = current(found);
    const type = titleById(r.tmdbId).type;
    const email = users.find((u) => u.id === r.userId)?.email;
    const createdAt = new Date(Date.now() - r.ageHours * 3_600_000).toISOString();
    return asRequest({ ...r, type, email, createdAt, seasons: type === "tv" ? (r.seasons ?? [1]) : [] });
  }

  return {
    made,
    current,
    listed,

    /** The parts of GET tv/{id} and movie/{id} that asking needs, on top of the title's own answer. */
    title(media, type, tmdbId) {
      const requested = [...made, ...listed(requests)]
        .filter((r) => r.tmdbId === tmdbId)
        .map((r) => ({ id: r.id, status: r.status, seasons: seasonsOf(type === "tv" ? { seasons: r.seasons ?? [1] } : {}) }));
      if (type !== "tv") return { ...media, mediaInfo: { ...media.mediaInfo, requests: requested } };
      const counts = SEASONS[tmdbId] ?? Array.from({ length: media.numberOfSeasons ?? 2 }, (_, i) => (i === 0 ? 10 : 8));
      return {
        ...media,
        numberOfSeasons: counts.length,
        seasons: counts.map((episodeCount, i) => ({ seasonNumber: i + 1, episodeCount })),
        mediaInfo: {
          ...media.mediaInfo,
          seasons: Object.entries(SEASON_STATUS[tmdbId] ?? {}).map(([n, status]) => ({ seasonNumber: Number(n), status })),
          requests: requested,
        },
      };
    },

    /** What a person's requests made here add to the limit they have used. */
    used(userId, type) {
      return made
        .filter((r) => r.userId === userId && r.type === type)
        .reduce((n, r) => n + (type === "tv" ? r.seasons.length : 1), 0);
    },

    /**
     * POST request, and GET/PUT/DELETE request/{id} for the ones made here or in the catalogue.
     * Undefined for anything else.
     */
    async handle(req, path, asUser, users) {
      if (path === "request" && req.method === "POST") {
        const input = await body(req);
        const userId = Number(asUser) || adminId;
        const request = {
          id: nextId++,
          type: input.mediaType,
          tmdbId: Number(input.mediaId),
          userId,
          email: users.find((u) => u.id === userId)?.email,
          seasons: input.seasons,
          status: userId === adminId ? 2 : 1,
          createdAt: new Date().toISOString(),
        };
        made.unshift(request);
        return asRequest(request);
      }
      const review = /^request\/(\d+)\/(approve|decline)$/.exec(path);
      if (review && req.method === "POST") {
        const id = Number(review[1]);
        const status = review[2] === "approve" ? 2 : 3;
        const own = made.find((r) => r.id === id);
        if (own) own.status = status;
        else if (find(id)) decided.set(id, status);
        else return undefined;
        return own ? asRequest(own) : fromCatalogue(id, users);
      }
      const match = /^request\/(\d+)$/.exec(path);
      if (!match) return undefined;
      const id = Number(match[1]);
      const request = made.find((r) => r.id === id);
      if (!request) {
        const answer = fromCatalogue(id, users);
        if (answer && req.method === "DELETE") removed.add(id);
        return answer;
      }
      if (req.method === "PUT") request.seasons = (await body(req)).seasons ?? request.seasons;
      if (req.method === "DELETE") made.splice(made.indexOf(request), 1);
      return asRequest(request);
    },
  };
}
