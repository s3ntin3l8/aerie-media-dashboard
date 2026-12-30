// A stateful Overseerr (issues, comments, its permissions), with Radarr, Sonarr and Bazarr beside
// it, answering a stubbed `fetch`. Like Overseerr, a comment leaves the report's `updatedAt` alone.

export interface StubComment {
  id: number;
  message: string;
  user: { id: number; displayName: string };
  createdAt: string;
}

export interface StubIssue {
  id: number;
  issueType: number;
  status: number;
  problemSeason: number;
  problemEpisode: number;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: number; displayName: string };
  modifiedBy?: { id: number };
  media: { id: number; tmdbId: number; mediaType: "movie" | "tv"; tvdbId?: number };
  comments: StubComment[];
}

/** 1 is the API key's owner. Only the listed ones may touch other people's reports. */
export const ACCOUNTS = [
  { id: 1, email: "admin@example.test", displayName: "Admin" },
  { id: 2, email: "friend@example.test", displayName: "Fran" },
  { id: 3, email: "helper@example.test", displayName: "Hal" },
];

export function overseerrStub() {
  const state = {
    issues: [] as StubIssue[],
    /** Accounts with MANAGE_ISSUES. */
    managers: new Set([1]),
    /** Every change that reached Overseerr: path and the account it was made as. */
    writes: [] as { path: string; as: number; message?: string }[],
    reads: [] as string[],
    /** Paths (without /api/v1/) or host names that answer 500. */
    down: new Set<string>(),
    titlesGone: false,
    audio: "ita",
    subtitles: "eng",
    bazarrSubtitles: [] as { code2: string; name: string }[],
    comment: 100,
  };

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const person = (id: number) => ({ id, displayName: ACCOUNTS.find((a) => a.id === id)?.displayName ?? `Account ${id}` });
  const now = () => new Date().toISOString();

  function add(id: number, by: number, over: Partial<StubIssue> & { note?: string } = {}): StubIssue {
    const { note = "Only Italian for me.", ...rest } = over;
    const issue: StubIssue = {
      id, issueType: 2, status: 1, problemSeason: 0, problemEpisode: 0,
      createdAt: now(), updatedAt: now(), createdBy: person(by),
      media: { id: 500, tmdbId: 603, mediaType: "movie" },
      comments: [{ id: ++state.comment, message: note, user: person(by), createdAt: now() }],
      ...rest,
    };
    state.issues.unshift(issue);
    return issue;
  }

  /** An answer made in Overseerr itself. */
  function say(issue: StubIssue, by: number, message: string) {
    issue.comments.push({ id: ++state.comment, message, user: person(by), createdAt: now() });
  }

  function close(issue: StubIssue, by: number, status = 2) {
    issue.status = status;
    issue.modifiedBy = { id: by };
    issue.updatedAt = now();
  }

  const listed = (i: StubIssue) => ({ ...i, comments: undefined });

  async function handle(input: string, init?: RequestInit): Promise<Response> {
    const url = new URL(input);
    const host = url.hostname;
    const path = url.pathname.replace(/^\/api\/v[13]\//, "");
    state.reads.push(`${host}:${path}${url.search}`);
    if (state.down.has(host) || state.down.has(path)) return json({ message: "boom" }, 500);
    if (host === "radarr") {
      if (state.titlesGone) return json([]);
      return json([{ id: 4, title: "The Matrix", movieFile: { size: 8 * 1024 ** 3, quality: { quality: { name: "Bluray-1080p" } }, mediaInfo: { audioLanguages: state.audio, subtitles: state.subtitles } } }]);
    }
    if (host === "sonarr") {
      if (path === "series") return json(state.titlesGone ? [] : [{ id: 5, title: "Thrones" }]);
      const file = (audio: string) => ({ size: 1024 ** 3, quality: { quality: { name: "WEBDL-720p" } }, mediaInfo: { audioLanguages: audio, subtitles: state.subtitles } });
      if (path === "episode") return json([{ episodeNumber: 1, episodeFile: file("eng/ita") }, { episodeNumber: 2, episodeFile: file(state.audio) }]);
      return json([{ seasonNumber: 1, ...file(state.audio) }, { seasonNumber: 2, ...file("eng") }]);
    }
    if (host === "bazarr") return json({ data: [{ radarrId: 4, subtitles: state.bazarrSubtitles, missing_subtitles: [] }] });

    if (path === "user") return json({ pageInfo: { results: ACCOUNTS.length }, results: ACCOUNTS });
    if (path === "request") return json({ results: [] });
    if (path === "movie/603" || path === "tv/1399") {
      if (state.titlesGone) return json({ message: "Unable to retrieve movie." }, 500);
      return path === "movie/603"
        ? json({ title: "The Matrix", releaseDate: "1999-03-31", posterPath: "/m.jpg", mediaInfo: { id: 500 } })
        : json({ name: "Thrones", externalIds: { tvdbId: 79201 }, mediaInfo: { id: 600 }, seasons: [{ seasonNumber: 1, episodeCount: 8 }] });
    }
    const asHeader = Number((init?.headers as Record<string, string> | undefined)?.["X-API-User"] ?? 0);
    const as = asHeader || 1;
    if (path === "issue" && init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      state.writes.push({ path, as, message: body.message });
      return json(add(state.issues.length + 40, as, { issueType: body.issueType, note: body.message }));
    }
    if (path === "issue") {
      // Like Overseerr, which refuses what its API description doesn't list.
      if ([...url.searchParams.keys()].some((k) => !["take", "skip", "sort", "filter", "requestedBy"].includes(k))) return json({ message: "Unknown query parameter" }, 400);
      const filter = url.searchParams.get("filter");
      const key = url.searchParams.get("sort") === "modified" ? "updatedAt" : "createdAt";
      const rows = state.issues
        .filter((i) => (filter === "open" ? i.status === 1 : filter === "resolved" ? i.status === 2 : true))
        .sort((a, b) => b[key].localeCompare(a[key]) || b.id - a.id);
      const skip = Number(url.searchParams.get("skip"));
      return json({ pageInfo: { results: rows.length }, results: rows.slice(skip, skip + Number(url.searchParams.get("take"))).map(listed) });
    }
    const probe = /^issueComment\/(\d+)$/.exec(path);
    if (probe) {
      const found = state.issues.flatMap((i) => i.comments).find((c) => c.id === Number(probe[1]));
      return found ? json(found) : json({ message: "Issue comment not found." }, 404);
    }
    const one = /^issue\/(\d+)(?:\/(comment|resolved|open))?$/.exec(path);
    if (!one) return json({}, 404);
    const issue = state.issues.find((i) => i.id === Number(one[1]));
    if (!issue) return json({ message: "Issue not found." }, 500);
    if (!one[2]) return json({ ...issue, modifiedBy: undefined });
    const allowed = state.managers.has(as) || issue.createdBy.id === as;
    // Overseerr's own numbers: 403 for a comment, 401 for a state.
    if (!allowed) return json({ message: "You do not have permission" }, one[2] === "comment" ? 403 : 401);
    const message = one[2] === "comment" ? (JSON.parse(String(init?.body)).message as string) : undefined;
    state.writes.push({ path, as, message });
    if (message !== undefined) say(issue, as, message);
    else close(issue, as, one[2] === "open" ? 1 : 2);
    return json(issue);
  }

  return { state, handle, add, say, close };
}
