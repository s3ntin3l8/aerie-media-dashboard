// ============================================================
// AERIE — who a read answers for (server-only)
// An admin who previews as a member asks with `?as=friend` and gets
// what a friend would get. For reading only: a route or action that
// changes something must never look at the parameter.
// ============================================================
import "server-only";
import { getSectionLevels } from "@/lib/auth/sectionLevels";
import type { AppUser } from "@/lib/types";

/** `user`, or for a real admin asking `?as=friend` the same person with a friend's role, group and levels. */
export async function viewerFor(request: Request, user: AppUser): Promise<AppUser> {
  if (user.role !== "admin" || new URL(request.url).searchParams.get("as") !== "friend") return user;
  const friend = { role: "user" as const, groups: ["friends"] };
  return { ...user, ...friend, levels: await getSectionLevels(friend) };
}
