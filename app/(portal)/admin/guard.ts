// Every Admin page calls this itself: Next.js can render a page without running its layout
// again, so a check in a layout alone would not cover them all. proxy.ts and the per-action
// requireAdmin() guards are the other two lines of defence.
import "server-only";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";

export async function guardAdminPage(): Promise<void> {
  const user = await getSessionUser();
  if (user.role !== "admin") redirect("/");
}
