/**
 * The fictional media catalogue behind the demo's fake upstream. Every panel
 * (now playing, requests, calendar, queue, history, leaderboard) draws its
 * titles and people from here, so they agree with each other, and nothing is a
 * real title or person. The mockups in docs/mockups/ use the same ones. Covers are
 * drawn in ./artwork.mjs over the two colours of `palette` (see ./posters.mjs).
 */

/** @typedef {{ tmdbId: number, type: "movie" | "tv", title: string, year: number, genres: string[], overview: string, palette: [string, string], rating: number, runtime: number, studio: string }} Title */

/** @type {Title[]} */
export const CATALOG = [
  { tmdbId: 9101, type: "movie", title: "Lantern Street", year: 2026, genres: ["Mystery", "Drama"], overview: "The lamps on one street stay lit all night, and nobody admits to paying for them.", palette: ["#f0a35e", "#2a1420"], rating: 7.8, runtime: 118, studio: "Northlight Pictures" },
  { tmdbId: 9102, type: "movie", title: "Salt Meridian", year: 2023, genres: ["Adventure"], overview: "Two surveyors race a rising tide to map the last dry road across a salt flat.", palette: ["#69bfae", "#0d2622"], rating: 7.1, runtime: 126, studio: "Tidewater Films" },
  { tmdbId: 9103, type: "movie", title: "Fourth Ferry", year: 2022, genres: ["Thriller"], overview: "Three ferries cross the strait each day. One foggy evening, a fourth one docks.", palette: ["#8fb58a", "#142414"], rating: 6.9, runtime: 104, studio: "Greywood" },
  { tmdbId: 9104, type: "movie", title: "Night Tram to Veldt", year: 2025, genres: ["Drama", "Romance"], overview: "Strangers share a sleeper tram across a continent with no timetable.", palette: ["#f2837a", "#3b1220"], rating: 8.0, runtime: 131, studio: "Parallel Rail" },
  { tmdbId: 9105, type: "movie", title: "Second Harvest", year: 2025, genres: ["Drama"], overview: "Two sisters return to their father's farm for one last season and stay for another.", palette: ["#d98f3d", "#2a1606"], rating: 7.4, runtime: 112, studio: "Deepfield" },
  { tmdbId: 9106, type: "movie", title: "The Cartographer's Daughter", year: 2024, genres: ["Adventure", "Family"], overview: "A girl inherits a half-finished atlas whose coastlines keep changing.", palette: ["#d9ac66", "#2c1e0c"], rating: 7.6, runtime: 109, studio: "Quillbird" },
  { tmdbId: 9107, type: "movie", title: "Ember & Static", year: 2025, genres: ["Sci-Fi", "Thriller"], overview: "A radio engineer decodes a signal that arrives three seconds before it is sent.", palette: ["#e9683a", "#1d0f0c"], rating: 7.9, runtime: 122, studio: "Static Lane" },
  { tmdbId: 9108, type: "movie", title: "The Far Quay", year: 2023, genres: ["Drama", "Mystery"], overview: "A harbour pilot retires to the one pier that no ship is allowed to use.", palette: ["#69bfae", "#0d2622"], rating: 7.3, runtime: 99, studio: "Ironwood" },
  { tmdbId: 9109, type: "movie", title: "Glasswing", year: 2022, genres: ["Fantasy"], overview: "A glassblower's apprentice breathes life into a moth that can carry messages.", palette: ["#a98bf0", "#1a1036"], rating: 6.8, runtime: 107, studio: "Lowtide" },
  { tmdbId: 9110, type: "movie", title: "Under the Tin Moon", year: 2026, genres: ["Comedy"], overview: "A failing roadside diner hires a fortune-teller who is only ever right about breakfast.", palette: ["#e8b93c", "#33220a"], rating: 0, runtime: 96, studio: "Sunday Ruckus" },
  { tmdbId: 9201, type: "tv", title: "Harbour Lights", year: 2024, genres: ["Drama"], overview: "A fishing town's lighthouse keepers keep each other's secrets through three stormy winters.", palette: ["#4f8fe0", "#0b1a3a"], rating: 8.3, runtime: 52, studio: "Seagate" },
  { tmdbId: 9202, type: "tv", title: "The Long Thaw", year: 2023, genres: ["Mystery", "Drama"], overview: "When the lake ice finally melts, a village learns what winter was hiding.", palette: ["#a9c7d6", "#1a2a33"], rating: 8.1, runtime: 48, studio: "Arctic Row" },
  { tmdbId: 9203, type: "tv", title: "Paper Cranes", year: 2025, genres: ["Comedy"], overview: "A struggling origami studio becomes the unlikely center of a small city's gossip.", palette: ["#e87fa6", "#2c0f1e"], rating: 7.5, runtime: 28, studio: "Foldline" },
  { tmdbId: 9204, type: "tv", title: "Saltwater Kin", year: 2025, genres: ["Drama", "Family"], overview: "Four cousins inherit a swimming school and one very old boat.", palette: ["#5fa8d3", "#0c2030"], rating: 7.7, runtime: 55, studio: "Ridgeline" },
  { tmdbId: 9205, type: "tv", title: "Little Orbit", year: 2024, genres: ["Animation", "Family"], overview: "A tiny satellite and its ground-crew pals explore the quiet corners of the solar system.", palette: ["#6fc7d8", "#10252d"], rating: 8.0, runtime: 22, studio: "Moonbean" },
  { tmdbId: 9206, type: "tv", title: "Midnight Ledger", year: 2023, genres: ["Crime"], overview: "A forensic accountant audits a city whose books only balance after dark.", palette: ["#7f8c96", "#12171b"], rating: 8.4, runtime: 50, studio: "Blackpage" },
  { tmdbId: 9207, type: "tv", title: "Brightwater Station", year: 2025, genres: ["Sci-Fi"], overview: "Eight engineers keep an ocean research station alive after the supply ships stop coming.", palette: ["#2bb3c5", "#05242b"], rating: 7.9, runtime: 46, studio: "Deepfield" },
  { tmdbId: 9208, type: "tv", title: "The Paper Harbour", year: 2011, genres: ["Drama", "Comedy"], overview: "A family of boat builders folds, floats and argues its way through eleven seasons.", palette: ["#d98a8a", "#2a1018"], rating: 7.2, runtime: 54, studio: "Highmesa" },
  { tmdbId: 9209, type: "tv", title: "Copper Hollow", year: 2024, genres: ["Fantasy"], overview: "A mining town's lanterns burn a different color for every lie told underground.", palette: ["#c7774a", "#2b1208"], rating: 7.6, runtime: 51, studio: "Ashen" },
  { tmdbId: 9210, type: "tv", title: "The Understudies", year: 2025, genres: ["Comedy", "Drama"], overview: "The backup cast of a touring theatre company keeps the show alive when the stars fall ill.", palette: ["#a65bc0", "#1c0b26"], rating: 7.8, runtime: 42, studio: "Footlight" },
  { tmdbId: 9111, type: "movie", title: "Winter Signal", year: 2019, genres: ["Drama"], overview: "Two radio operators share a mountain hut, a stove and one working microphone.", palette: ["#9fb4e8", "#141b36"], rating: 7.2, runtime: 101, studio: "Arctic Row" },
];

/**
 * Invented people of a title, by its TMDB id: who made it, and [name, role] in the order of the cast.
 * `trailer` is the video's key.
 * @type {Record<number, { trailer: string, by: string[], cast: [string, string][] }>}
 */
export const CREDITS = {
  9104: {
    trailer: "demo-tram-01",
    by: ["Marit Solberg"],
    cast: [["Edda Marlow", "Inspector Vale"], ["Tobin Ash", "The driver"], ["Ines Calder", "Mara"], ["Jonah Pryce", "Station master"], ["Lio Renner", "Peet"], ["Suri Halden", "The passenger"], ["Otto Brand", "Conductor"], ["Wren Achter", "Dr. Loom"]],
  },
  9201: {
    trailer: "demo-light-01",
    by: ["Arne Vollmer", "Pia Castell"],
    cast: [["Runa Ostby", "Keeper Signe"], ["Calum Reyl", "Eirik"], ["Nadia Ferrant", "The harbour master"], ["Bram Ettinger", "Old Joss"], ["Lotte Imrie", "Kaia"], ["Severin Oake", "The doctor"], ["Mina Torvald", "Liv"], ["Dario Quell", "Pilot"]],
  },
};

/** Look a title up by its (fake) TMDB id. */
export const titleById = (tmdbId) => CATALOG.find((t) => t.tmdbId === Number(tmdbId));

/** The (fake) TVDB id of a series, what Sonarr and a series' page know it by. */
export const tvdbIdOf = (tmdbId) => tmdbId + 70_000;
export const titleByTvdbId = (tvdbId) => CATALOG.find((t) => t.type === "tv" && tvdbIdOf(t.tmdbId) === Number(tvdbId));

/**
 * People. `id` doubles as the Overseerr and Plex user id; `email` is what ties a
 * request or stream to a portal member. `color` tints the generated avatar.
 */
export const USERS = [
  { id: 2, name: "Ada Lind", username: "ada", email: "ada@aerie.example", color: "#7a6a2c" },
  { id: 3, name: "Milo Brandt", username: "milo", email: "milo@aerie.example", color: "#2f7f8f" },
  { id: 4, name: "Cleo Hart", username: "cleo", email: "cleo@aerie.example", color: "#b4447a" },
  { id: 5, name: "Noah Reyes", username: "noah", email: "noah@aerie.example", color: "#a8553a" },
  { id: 6, name: "Jonas Weir", username: "jonas", email: "jonas@aerie.example", color: "#8a6a2f" },
  { id: 7, name: "Finn Okafor", username: "finn", email: "finn@aerie.example", color: "#4a7f52" },
];

/**
 * The portal admin the capture script signs in as (see instance.mjs). It also exists as an
 * Overseerr/Plex user, so the dashboard shows it as linked, with request quotas.
 */
export const ADMIN = { id: 1, name: "Demo Admin", username: "admin", email: "demo@aerie.invalid", color: "#7e57c2" };

/**
 * The second account of a branch preview, a member who is not an admin (see friend.mjs). Its
 * own Overseerr and Plex user, so a friend preview has something of its own to show.
 */
export const FRIEND = { id: 8, name: "Demo Friend", username: "friend", email: "friend@aerie.invalid", color: "#3f6fb0" };

/** Everyone who has an Overseerr and Plex account. */
export const ACCOUNTS = [ADMIN, ...USERS, FRIEND];

export const userById = (id) => ACCOUNTS.find((u) => u.id === Number(id));

/** Library sizes (Tautulli `get_libraries`). */
export const LIBRARIES = {
  movies: { name: "Movies", count: 1284 },
  shows: { name: "TV Shows", count: 312 },
  music: { name: "Music", artists: 214 },
};

/**
 * What the library server says was added, newest first (Tautulli `get_recently_added`): `grain` is what a series row
 * stands for. The last one is older than the start page's 30 days.
 * @type {{ tmdbId: number, ageDays: number, grain?: "episode" | "season" | "show" }[]}
 */
export const RECENTLY_ADDED = [
  { tmdbId: 9204, ageDays: 0.9, grain: "episode" },
  { tmdbId: 9102, ageDays: 1.1 },
  { tmdbId: 9202, ageDays: 2, grain: "season" },
  { tmdbId: 9101, ageDays: 3 },
  { tmdbId: 9106, ageDays: 4 },
  { tmdbId: 9204, ageDays: 4.5, grain: "episode" },
  { tmdbId: 9206, ageDays: 6, grain: "season" },
  { tmdbId: 9108, ageDays: 18 },
  { tmdbId: 9111, ageDays: 45 },
];

/** A series of which only some episodes are here (Overseerr status 4; Sonarr has the counts). */
export const PARTIAL = { tmdbId: 9202, have: 6, total: 10 };

/**
 * Searches that find titles by another name, as TMDB's alternative titles do: with "night" every answer
 * of the search shows at once (in the library, partly, on its way, waiting for an OK, not here).
 */
export const ALSO_FOUND = { night: [9206, 9104, 9102, 9202, 9107, 9110, 9103] };

/** Titles the library doesn't have and nobody asked for: they get a Request button. */
export const NOT_HERE = [9103];

/** Each person's watchlist, by Overseerr user id. */
export const WATCHLISTS = { 1: [9110, 9203, 9209, 9103], 2: [9210, 9111], 4: [9109] };

/**
 * Overseerr requests, newest first. `status`: 1 pending, 2 approved, 3 declined;
 * `mediaStatus`: 1 unknown, 2 pending, 3 processing, 4 partial, 5 available.
 * `ageHours` is relative to the demo server's start, so dates always look fresh.
 * `seasons` of a series are season 1 unless said.
 *
 * The admin and the friend have one request in each state the Requests page knows; what makes
 * the state (queue, files, release dates) is in ./upstream.mjs.
 * @type {{ id: number, tmdbId: number, userId: number, status: number, mediaStatus: number, ageHours: number, seasons?: number[] }[]}
 */
export const REQUESTS = [
  { id: 41, tmdbId: 9110, userId: 1, status: 1, mediaStatus: 2, ageHours: 3 }, // waiting for an OK
  { id: 40, tmdbId: 9207, userId: 1, status: 2, mediaStatus: 3, ageHours: 5 }, // not aired yet
  { id: 39, tmdbId: 9107, userId: 2, status: 2, mediaStatus: 3, ageHours: 6 },
  { id: 45, tmdbId: 9107, userId: FRIEND.id, status: 2, mediaStatus: 3, ageHours: 7 }, // downloading
  { id: 38, tmdbId: 9210, userId: 6, status: 2, mediaStatus: 3, ageHours: 10 },
  { id: 37, tmdbId: 9104, userId: 1, status: 2, mediaStatus: 3, ageHours: 20 }, // downloading
  { id: 36, tmdbId: 9203, userId: 3, status: 1, mediaStatus: 2, ageHours: 26, seasons: [1, 2] },
  { id: 35, tmdbId: 9205, userId: 2, status: 1, mediaStatus: 5, ageHours: 40, seasons: [3] },
  { id: 34, tmdbId: 9106, userId: 6, status: 2, mediaStatus: 5, ageHours: 52 },
  { id: 33, tmdbId: 9209, userId: 3, status: 2, mediaStatus: 3, ageHours: 70 },
  { id: 44, tmdbId: 9209, userId: FRIEND.id, status: 2, mediaStatus: 3, ageHours: 72 }, // stuck
  { id: 32, tmdbId: 9102, userId: 1, status: 2, mediaStatus: 5, ageHours: 96 }, // ready
  { id: 43, tmdbId: 9101, userId: FRIEND.id, status: 2, mediaStatus: 5, ageHours: 100 }, // ready
  { id: 31, tmdbId: 9206, userId: 4, status: 2, mediaStatus: 5, ageHours: 130 },
  { id: 27, tmdbId: 9202, userId: 1, status: 2, mediaStatus: 4, ageHours: 140 }, // some episodes
  { id: 30, tmdbId: 9109, userId: 7, status: 3, mediaStatus: 1, ageHours: 160 },
  { id: 42, tmdbId: 9109, userId: FRIEND.id, status: 3, mediaStatus: 1, ageHours: 170 }, // declined
  { id: 29, tmdbId: 9208, userId: 1, status: 3, mediaStatus: 1, ageHours: 200, seasons: Array.from({ length: 11 }, (_, i) => i + 1) }, // declined
  { id: 28, tmdbId: 9108, userId: 6, status: 2, mediaStatus: 5, ageHours: 260 },
];

/**
 * Titles the capture script waits to see rendered. Overseerr enrichment (title and
 * poster) lands on later polls, so seeing the newest requested titles proves the
 * Requests view is populated and not still showing "Request 41".
 */
export const SETTLE_TITLES = REQUESTS.slice(0, 3).map((r) => titleById(r.tmdbId).title);
