"use server";
import { redirect } from "next/navigation";
import { signOut } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { setFavorites, setDashboards, getFavorites, getServiceConfigs } from "@/lib/integrations/registry";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import type { DashboardStore } from "@/lib/types";

export async function signOutAction() {
  // A relative redirect of our own: see app/login/actions.ts.
  await signOut({ redirect: false });
  redirect("/login");
}

/** Persist the signed-in user's pinned-favorite service ids. */
export async function setFavoritesAction(ids: string[]) {
  const user = await getSessionUser();
  // A defensive guest has no users row; skip to avoid an FK failure.
  if (!user || user.id === "anon") return;
  // The browser never got the pins on services this person can't see: keep those.
  const sees = await getServiceAccess(user);
  const hiddenIds = new Set((await getServiceConfigs()).filter((s) => !sees(s)).map((s) => s.id));
  const unseen = hiddenIds.size > 0 ? (await getFavorites(user.id)).filter((id) => hiddenIds.has(id) && !ids.includes(id)) : [];
  await setFavorites(user.id, [...ids, ...unseen]);
}

/** Persist the signed-in user's per-role modular-homescreen layouts. */
export async function setDashboardsAction(store: DashboardStore) {
  const user = await getSessionUser();
  // A defensive guest has no users row; skip to avoid an FK failure.
  if (!user || user.id === "anon") return;
  // The dashboard is for admins.
  if (user.role !== "admin") return;
  await setDashboards(user.id, store);
}
