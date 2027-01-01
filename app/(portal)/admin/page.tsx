import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ServicesView } from "@/components/views/admin/ServicesView";
import { guardAdminPage } from "./guard";

export const metadata: Metadata = { title: "Settings: Services" };

// Session is request-scoped; never prerender the admin shell.
export const dynamic = "force-dynamic";

// The parts used to be tabs, `/admin?tab=<id>`. Any other value opens Services.
const OLD_TABS = new Map([
  ["members", "/admin/people"],
  ["visibility", "/admin/permissions"],
  ["permissions", "/admin/permissions"],
  ["plex", "/admin/services/plex"],
  ["operations", "/admin/activity"],
]);

export default async function AdminServicesPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  await guardAdminPage();
  const { tab } = await searchParams;
  const moved = typeof tab === "string" ? OLD_TABS.get(tab) : undefined;
  if (moved) redirect(moved);
  return <ServicesView />;
}
