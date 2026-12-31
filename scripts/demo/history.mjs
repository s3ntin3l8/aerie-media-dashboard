/**
 * Requests from long ago: what "Earlier" holds beside the recent ones. Only the page-by-page read
 * answers with them, so no other screen counts them. Same shape as REQUESTS in ./catalog.mjs; a
 * `mediaStatus` of 1 with a `status` of 5 is a title removed since.
 */
import { ADMIN } from "./catalog.mjs";

const DAY = 24;

export const LONG_AGO = [
  { id: 14, tmdbId: 9110, userId: 4, status: 2, mediaStatus: 3, ageHours: 45 * DAY }, // approved, not here yet
  { id: 13, tmdbId: 9104, userId: 3, status: 3, mediaStatus: 1, ageHours: 62 * DAY },
  { id: 12, tmdbId: 9105, userId: ADMIN.id, status: 2, mediaStatus: 5, ageHours: 75 * DAY },
  { id: 11, tmdbId: 9103, userId: ADMIN.id, status: 5, mediaStatus: 1, ageHours: 96 * DAY }, // removed since
  { id: 10, tmdbId: 9201, userId: ADMIN.id, status: 3, mediaStatus: 1, ageHours: 120 * DAY },
];

export const LONG_AGO_DECISIONS = [
  { id: 14, decision: "approved" },
  { id: 13, decision: "declined", reason: "There is no good copy of it yet." },
  { id: 12, decision: "approved" },
  { id: 10, decision: "declined", reason: "It takes too much space right now." },
];
