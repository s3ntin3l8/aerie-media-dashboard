// ============================================================
// AERIE — neutral names for services (client-safe, pure)
// Data carries the id of the service it came from: in artwork
// links, in `source` / `svc` tags and in item ids. Someone who
// may not see the service gets one of these instead; the
// artwork route and the pages that ask for a source map it back.
// ============================================================

const ALIASES: Record<string, string> = {
  tautulli: "s1",
  jellyfin: "s2",
  audiobookshelf: "s3",
  overseerr: "s4",
  sonarr: "s5",
  radarr: "s6",
  plex: "s7",
  listenarr: "s8",
  lazylibrarian: "s9",
  nzbget: "s10",
  qbittorrent: "s11",
};

const SERVICES = new Map(Object.entries(ALIASES).map(([service, alias]) => [alias, service]));

export function sourceAlias(service: string): string {
  return Object.hasOwn(ALIASES, service) ? ALIASES[service] : service;
}

/** The service behind a tag; a tag that is no alias is returned as it is. */
export function sourceFromAlias(tag: string): string {
  return SERVICES.get(tag) ?? tag;
}

export function isAlias(tag: string): boolean {
  return SERVICES.has(tag);
}

/** `/api/artwork` link that doesn't say which service holds the picture. */
export function neutralArtworkUrl(url: string): string {
  if (!url.startsWith("/api/artwork?")) return url;
  const [path, query] = url.split("?", 2);
  const params = query.split("&");
  const svcAt = params.findIndex((p) => p.startsWith("svc="));
  if (svcAt < 0) return url;
  const svc = sourceFromAlias(params[svcAt].slice(4));
  params[svcAt] = `svc=${sourceAlias(svc)}`;
  if (svc === "sonarr" || svc === "radarr") {
    // Their cover paths start with the URL base, often the service's name. The route
    // only uses what follows from /MediaCover/.
    const refAt = params.findIndex((p) => p.startsWith("ref="));
    if (refAt >= 0) {
      const ref = decodeURIComponent(params[refAt].slice(4));
      const cover = ref.indexOf("/MediaCover/");
      if (cover > 0) params[refAt] = `ref=${encodeURIComponent(ref.slice(cover))}`;
    }
  }
  return `${path}?${params.join("&")}`;
}
