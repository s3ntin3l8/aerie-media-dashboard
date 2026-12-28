// ============================================================
// AERIE — keep-alive embed helpers (pure, client-safe)
// Extracted from EmbedHost so the lazy-mount + prune logic is unit-testable
// without standing up the full provider/iframe tree.
// ============================================================

/** Parse the service id out of a `/s/<id>` pathname, else null. */
export function serviceIdFromPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const m = /^\/s\/([^/]+)/.exec(pathname);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * Which embedded apps stay mounted. `apps` are the embeddable apps this person may see.
 * - Desktop: the kept ones that were opened, plus the open one for as long as it is open.
 * - Phone: only the one opened last. After narrowing with several mounted, the one on
 *   screen stays, else the last opened one. `unopened` (loaded in advance, never opened)
 *   don't count there.
 * Never reorders: moving an iframe in the DOM reloads it.
 */
export function nextEmbedIds(
  prev: string[],
  apps: { id: string; keepAlive?: boolean }[],
  openId: string | null,
  { phone, lastOpened, unopened = [] }: { phone: boolean; lastOpened: string | null; unopened?: string[] },
): string[] {
  const open = apps.some((a) => a.id === openId) ? openId : null;
  if (!phone) return nextMountedIds(prev, apps.filter((a) => a.keepAlive || a.id === open).map((a) => a.id), open);
  const held = prev.filter((id) => apps.some((a) => a.id === id) && (id === open || !unopened.includes(id)));
  const one = open ?? (lastOpened && held.includes(lastOpened) ? lastOpened : held[held.length - 1]);
  const next = one ? [one] : [];
  return next.length === prev.length && next[0] === prev[0] ? prev : next;
}

/**
 * Reduce the set of mounted (kept-alive) embed ids.
 * - Lazy: the active id is added the first time it's opened.
 * - Prune: ids no longer in `keepIds` (flag turned off, service deactivated/deleted) drop out.
 * Returns the SAME array reference when nothing changed, so callers can skip a re-render.
 */
export function nextMountedIds(prev: string[], keepIds: string[], activeId: string | null): string[] {
  const allowed = new Set(keepIds);
  const kept = prev.filter((id) => allowed.has(id));
  const next = activeId && allowed.has(activeId) && !kept.includes(activeId) ? [...kept, activeId] : kept;
  return next.length === prev.length && next.every((id, i) => id === prev[i]) ? prev : next;
}
