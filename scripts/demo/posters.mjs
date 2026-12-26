/**
 * Artwork for the fictional catalogue: posters and backdrops from the drawn covers in
 * ./artwork.mjs, and avatars, all as dependency-free SVG, so the demo needs no image files and no network. The Aerie
 * artwork proxy passes the content type through, and an <img> renders SVG, so
 * nothing downstream needs a raster image.
 */
import { BACKDROPS, BACKDROP_TOP, COVERS } from "./artwork.mjs";
import { CATALOG, titleById, userById } from "./catalog.mjs";

const escapeXml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const SIZES = { poster: [300, 450], backdrop: [960, 540], avatar: [96, 96] };

// Whatever doesn't fit is cut off on the left: the wide backdrops have their subject on the right.
const open = (w, h, viewBox = `0 0 ${w} ${h}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${w}" height="${h}" preserveAspectRatio="xMaxYMid slice">`;

/** Artwork for one catalogue entry: poster (2:3) or backdrop (16:9). An id without a cover gets the plain gradient. */
export function coverSvg({ tmdbId, palette, kind = "poster" }) {
  const [w, h] = SIZES[kind] ?? SIZES.poster;
  const wide = kind === "backdrop" ? BACKDROPS[tmdbId] : undefined;
  if (wide) return `${open(w, h, wide.viewBox)}${wide.body}</svg>`;
  const [a, b] = palette;
  const viewBox = kind === "backdrop" ? `0 ${BACKDROP_TOP[tmdbId] ?? 90} 200 112.5` : "0 0 200 300";
  return `${open(w, h, viewBox)}<defs><linearGradient id="cover" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".88" stop-color="${b}"/></linearGradient></defs><rect width="200" height="300" fill="url(#cover)"/>${COVERS[tmdbId] ?? ""}</svg>`;
}

/** A person's initial on their colour (square; the app rounds it). */
export function avatarSvg({ name, color }) {
  const [w, h] = SIZES.avatar;
  const initial = escapeXml(name.trim().charAt(0).toUpperCase() || "?");
  return `${open(w, h)}<rect width="${w}" height="${h}" fill="${color}"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="44" fill="#fff">${initial}</text></svg>`;
}

const svg = (body) => ({ contentType: "image/svg+xml", body });

/** Artwork for a title id, as `{ contentType, body }`. Unknown ids get a neutral grey card. */
export function posterForTitle(tmdbId, kind = "poster") {
  return svg(coverSvg({ tmdbId, palette: titleById(tmdbId)?.palette ?? ["#546e7a", "#263238"], kind }));
}

/** Artwork for a user id. */
export function avatarForUser(userId) {
  const u = userById(userId);
  return svg(avatarSvg({ name: u?.name ?? "?", color: u?.color ?? "#546e7a" }));
}

/**
 * Artwork for an Overseerr/*arr poster ref such as "/demo-9101.jpg" (also matches
 * "/MediaCover/9101/poster.jpg" and "/library/metadata/9101/thumb/1"). Falls back to the first
 * catalogue entry when the ref carries no known id.
 */
export function posterForRef(ref, kind = "poster") {
  return posterForTitle(/(\d{4})/.exec(String(ref))?.[1] ?? CATALOG[0].tmdbId, kind);
}

/** A neutral rounded tile with the slug's initial; stands in for a dashboard-icons CDN logo. */
export function iconTile(slug) {
  const initial = escapeXml(String(slug).trim().charAt(0).toUpperCase() || "?");
  const hue = [...String(slug)].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 360, 7);
  return svg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect width="64" height="64" rx="14" fill="hsl(${hue} 38% 42%)"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="32" fill="#fff">${initial}</text></svg>`,
  );
}
