/**
 * The portal account id for a signed-in session user: the key of the mirrored
 * `users` row, and what `MediaRequest.portalUser` refers to. Sessions don't
 * necessarily carry an `id`, hence the fallbacks. Every server path that compares
 * ids must derive it here so they can't disagree.
 */
export function portalUserId(user: { id?: string | null; email?: string | null; name?: string | null }): string {
  return user.id || user.email || user.name || "user";
}
