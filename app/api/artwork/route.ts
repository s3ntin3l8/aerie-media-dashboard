import { NextRequest, NextResponse } from "next/server";
import { getServiceConfigs, getServiceCredentials } from "@/lib/integrations/registry";
import { authedFetchRaw } from "@/lib/integrations/forwardAuth";
import { auth } from "@/auth";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { isAlias, sourceFromAlias } from "@/lib/sourceAlias";

// Server-side cover-art proxy. Resolves the upstream image URL with the
// service's stored credentials (never exposed to the client) and streams
// the bytes back. Used by PosterTile via /api/artwork?svc=…&ref=…
export const dynamic = "force-dynamic";

type Kind = "poster" | "backdrop" | "avatar" | "profile";

// Target dimensions per artwork kind: tall poster, wide backdrop, square avatar, small portrait of a person.
const DIMS: Record<Kind, { w: number; h: number }> = {
  poster: { w: 300, h: 450 },
  backdrop: { w: 960, h: 540 },
  avatar: { w: 80, h: 80 },
  profile: { w: 185, h: 278 },
};

// Browser cache lifetime per kind. Posters/backdrops for a given ref are immutable
// (a movie's artwork doesn't change), so cache them for a month and skip revalidation.
// Avatars can change (a user swaps their photo) so keep them shorter.
const CACHE_CONTROL: Record<Kind, string> = {
  poster: "private, max-age=2592000, immutable",
  backdrop: "private, max-age=2592000, immutable",
  avatar: "private, max-age=86400",
  profile: "private, max-age=2592000, immutable",
};

// `ref` is concatenated raw into a URL *path* for the overseerr/*arr cases (not encoded as a
// query param), so constrain it to a plain absolute path: a leading "/", but not "//"
// (protocol-relative) or a backslash that a URL parser could fold into the authority. The origin
// guard in GET() is the real backstop against request forgery; this rejects obvious abuse early.
export function isPlainPath(ref: string): boolean {
  return ref.startsWith("/") && !ref.startsWith("//") && !ref.includes("\\");
}

// Tautulli's `pms_image_proxy?img=` will fetch ANY URL it's handed, so an unconstrained `ref`
// lets an authenticated user pivot a second-order SSRF through the Tautulli host (internal
// services, cloud-metadata endpoints). Constrain it to what legitimately flows through: a plain
// Plex image path (e.g. /library/metadata/…/thumb/…), or an https plex.tv host (the user_thumb
// avatars the comment below references). Everything else is rejected.
export function isTautulliRef(ref: string): boolean {
  if (isPlainPath(ref)) return true;
  try {
    const u = new URL(ref);
    return u.protocol === "https:" && (u.hostname === "plex.tv" || u.hostname.endsWith(".plex.tv"));
  } catch {
    return false;
  }
}

type Size = "small" | "medium" | "original";

// Height suffix of the smaller poster copies Radarr/Sonarr keep beside the original.
const ARR_POSTER_SUFFIX: Record<Size, string> = { small: "-250", medium: "-500", original: "" };

// The only part of an *arr `ref` that is used: a numeric id and a known cover file name. Whatever
// precedes /MediaCover/ (a URL base) and the query string (a cache buster) are not sent upstream.
const ARR_COVER = /^(?:\/[^/]+)*\/MediaCover\/(\d+)\/(poster|fanart|banner|screenshot|headshot|clearlogo)\.(jpg|jpeg|png|gif|webp)$/i;

function arrCoverPath(ref: string, kind: Kind, size: Size): string | null {
  if (!isPlainPath(ref)) return null;
  const path = ref.split(/[?#]/)[0];
  if (path.includes("..")) return null;
  const match = ARR_COVER.exec(path);
  if (!match) return null;
  const [, id, name, ext] = match;
  // The small fanart copies are only 360px high, so a backdrop takes the original.
  if (kind === "backdrop") return `/api/v3/mediacover/${id}/fanart.jpg`;
  const suffix = name.toLowerCase() === "poster" ? ARR_POSTER_SUFFIX[size] : "";
  return `/api/v3/mediacover/${id}/${name}${suffix}.${ext}`;
}

function upstreamUrl(svc: string, baseUrl: string, apiKey: string | null, ref: string, kind: Kind, size: Size): string | null {
  const base = baseUrl.replace(/\/$/, "");
  const { w, h } = DIMS[kind];
  switch (svc) {
    case "tautulli":
      if (!apiKey) return null;
      // pms_image_proxy proxies both Plex library image paths and external URLs
      // (e.g. a plex.tv user_thumb avatar), so the same call serves every kind.
      // Constrain `ref` first — see isTautulliRef — so it can't be aimed at internal hosts.
      if (!isTautulliRef(ref)) return null;
      return `${base}/api/v2?apikey=${apiKey}&cmd=pms_image_proxy&img=${encodeURIComponent(ref)}&width=${w}&height=${h}&fallback=${kind === "backdrop" ? "art" : "poster"}`;
    case "jellyfin": {
      if (kind === "avatar") {
        // ref is a Jellyfin user id
        return `${base}/Users/${encodeURIComponent(ref)}/Images/Primary?width=${w}&height=${h}&quality=90${apiKey ? `&api_key=${apiKey}` : ""}`;
      }
      const imageType = kind === "backdrop" ? "Backdrop" : "Primary";
      return `${base}/Items/${encodeURIComponent(ref)}/Images/${imageType}?fillHeight=${h}&fillWidth=${w}&quality=${kind === "backdrop" ? 85 : 90}${apiKey ? `&api_key=${apiKey}` : ""}`;
    }
    case "audiobookshelf":
      if (!apiKey) return null;
      // ref is a library-item id (li_…); the cover endpoint accepts ?token= for GET requests.
      // ABS now-playing only requests "poster" kind (tracks have no backdrop).
      return `${base}/api/items/${encodeURIComponent(ref)}/cover?token=${encodeURIComponent(apiKey)}`;
    case "overseerr":
      // ref is a TMDB poster_path or backdrop_path (e.g. "/b8VtW6I.jpg"); proxy through to
      // avoid exposing the TMDB CDN directly and to apply our cache headers.
      if (!isPlainPath(ref)) return null;
      return `https://image.tmdb.org/t/p/${kind === "backdrop" ? "w1280" : kind === "profile" ? "w185" : "w342"}${ref}`;
    case "sonarr":
    case "radarr": {
      // /MediaCover/ belongs to their web UI and needs a browser sign-in; the same files are
      // served by the API, which takes the key (sent as a header in GET()).
      const path = arrCoverPath(ref, kind, size);
      return path ? `${base}${path}` : null;
    }
    default:
      return null;
  }
}

export async function GET(req: NextRequest) {
  // In-handler auth gate (defence in depth — middleware also protects this route). This route
  // streams bytes fetched with stored service credentials and is an SSRF surface, so never serve
  // it to an unauthenticated caller even if middleware is ever misconfigured.
  const session = await auth();
  if (!session?.user) return new NextResponse("unauthorized", { status: 401 });

  // Non-admins get neutral aliases in place of the service id (lib/sourceAlias.ts).
  const tag = req.nextUrl.searchParams.get("svc") || "";
  const svc = sourceFromAlias(tag);
  const ref = req.nextUrl.searchParams.get("ref") || "";
  const kindParam = req.nextUrl.searchParams.get("kind") || "poster";
  const kind: Kind = kindParam === "backdrop" || kindParam === "avatar" || kindParam === "profile" ? kindParam : "poster";
  const sizeParam = req.nextUrl.searchParams.get("size");
  const size: Size = sizeParam === "small" || sizeParam === "original" ? sizeParam : "medium";
  if (!svc || !ref) return new NextResponse("missing svc/ref", { status: 400 });

  // A service that is hidden from the person or switched off answers like one that doesn't exist.
  // An alias is let through: titles from a hidden service stay in the data, and their pictures
  // are linked that way.
  if (session.user.role !== "admin" && !isAlias(tag)) {
    const [sees, configs] = await Promise.all([
      getServiceAccess({ role: "user", groups: session.user.groups ?? [] }),
      getServiceConfigs(),
    ]);
    const config = configs.find((c) => c.id === svc);
    if (!config?.active || !sees(config)) return new NextResponse("unknown service", { status: 404 });
  }

  const creds = await getServiceCredentials(svc);
  if (!creds) return new NextResponse("unknown service", { status: 404 });

  const url = upstreamUrl(svc, creds.baseUrl, creds.apiKey, ref, kind, size);
  if (!url) return new NextResponse("unsupported", { status: 400 });

  // SSRF guard: pin the upstream host to the service's own host (tautulli/jellyfin/abs/*arr) or
  // the fixed TMDB CDN host (overseerr). `ref` is user-supplied but only reaches the URL path, so
  // it can never change the host — this rejects any forged host outright. Legitimate refs always
  // keep the expected host, so nothing real is blocked.
  let target: URL;
  let expectedHost: string;
  try {
    target = new URL(url);
    expectedHost = svc === "overseerr" ? "image.tmdb.org" : new URL(creds.baseUrl).hostname;
  } catch {
    return new NextResponse("bad url", { status: 400 });
  }
  if (target.hostname !== expectedHost) return new NextResponse("blocked", { status: 400 });

  try {
    // redirect: "manual" — the SSRF host-pin above only validates the *initial* target, so following
    // a 30x would let a compromised/malicious upstream bounce this credential-bearing fetch to an
    // arbitrary host. Manual redirects surface as res.ok === false, which the guard below turns into
    // a 502 (fails closed). Legitimate image endpoints all serve bytes at 200, so nothing real breaks.
    // Radarr/Sonarr are reached like their data calls: key in a header, plus the service's
    // self-signed-TLS preference and forward-auth.
    const res = svc === "sonarr" || svc === "radarr"
      ? await authedFetchRaw(svc, target.href, {
          service: svc,
          headers: { "X-Api-Key": creds.apiKey ?? "" },
          insecureTls: creds.insecureTls,
          redirect: "manual",
          timeoutMs: 6000,
        })
      : await fetch(target, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(6000) });
    if (!res.ok || !res.body) return new NextResponse("upstream error", { status: 502 });
    return new NextResponse(res.body, {
      status: 200,
      headers: {
        "Content-Type": res.headers.get("content-type") || "image/jpeg",
        "Cache-Control": CACHE_CONTROL[kind],
      },
    });
  } catch {
    return new NextResponse("fetch failed", { status: 502 });
  }
}
