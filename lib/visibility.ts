import type { Category, Role } from "@/lib/types";
import type { VisibilityRow } from "@/lib/integrations/registry";

/**
 * Categories whose services are visible to non-admins by default — i.e. for a
 * group without an explicit visibility rule. Streaming and requests are
 * member-facing; infra / monitoring / automation are admin tooling and stay
 * admin-only unless an admin explicitly shares them.
 */
const MEMBER_VISIBLE_CATS: ReadonlySet<Category> = new Set<Category>(["stream", "request"]);

/** Whether a service in this category defaults to visible for non-admins. */
export function defaultVisibleToMembers(cat: Category): boolean {
  return MEMBER_VISIBLE_CATS.has(cat);
}

/**
 * Whether this person may see the service. Admins see everything. Anyone else sees it
 * if any of their groups may: that group's rule wins, else the category default.
 *
 * `user.groups` must be the groups that count (`countingGroups()` on the server: the
 * listed ones, else the fallback group). With no group, nothing is visible.
 */
export function isVisible(
  service: { id: string; cat: Category },
  user: { role: Role; groups: readonly string[] },
  visibility: VisibilityRow[]
): boolean {
  if (user.role === "admin") return true;
  return user.groups.some((group) => {
    const rule = visibility.find((v) => v.serviceId === service.id && v.groupName === group);
    return rule ? rule.visible : defaultVisibleToMembers(service.cat);
  });
}
