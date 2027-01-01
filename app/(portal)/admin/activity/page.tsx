import type { Metadata } from "next";
import { ActivityView } from "@/components/views/admin/ActivityView";
import { guardAdminPage } from "../guard";

export const metadata: Metadata = { title: "Settings: Activity" };

// Session is request-scoped; never prerender the admin shell.
export const dynamic = "force-dynamic";

export default async function AdminActivityPage() {
  await guardAdminPage();
  return <ActivityView />;
}
