// ============================================================
// AERIE — order of pinned apps (pure, client-safe)
// ============================================================

/** `ids` with the entry `id` moved to position `to` (clamped). */
export function moveTo(ids: string[], id: string, to: number): string[] {
  if (!ids.includes(id)) return ids;
  const rest = ids.filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, id);
  return rest;
}

/** Reorders the favourites named in `order` and leaves every other one (a pin on a
 *  service that isn't shown right now) in its place. */
export function applyOrder(favorites: string[], order: string[]): string[] {
  const shown = new Set(favorites);
  const moved = new Set(order);
  const queue = order.filter((id) => shown.has(id));
  return favorites.map((id) => (moved.has(id) ? (queue.shift() as string) : id));
}
