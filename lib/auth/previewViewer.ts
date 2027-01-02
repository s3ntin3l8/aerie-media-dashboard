// ============================================================
// AERIE — who a read answers for (server-only)
// An admin who previews as a member asks with `?as=friend` and gets
// what a friend would get. For reading only: a route or action that
// changes something must never look at the parameter.
// ============================================================
import "server-only";
import { getSectionLevels } from "@/lib/auth/sectionLevels";
import type { AppUser } from "@/lib/types";

/** An admin as a friend: the same person with a friend's role, group and levels. Anyone else stays as they are. */
export async function friendView(user: AppUser): Promise<AppUser> {
  if (user.role !== "admin") return user;
  const friend = { role: "user" as const, groups: ["friends"] };
  return { ...user, ...friend, levels: await getSectionLevels(friend) };
}

/** Who a read answers for: `user`, or what `friendView` makes of them with `?as=friend`. */
export async function viewerFor(request: Request, user: AppUser): Promise<AppUser> {
  return new URL(request.url).searchParams.get("as") === "friend" ? friendView(user) : user;
}
