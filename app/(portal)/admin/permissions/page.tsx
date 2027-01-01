import type { Metadata } from "next";
import { PermissionsView } from "@/components/views/admin/PermissionsView";
import { guardAdminPage } from "../guard";

export const metadata: Metadata = { title: "Settings: Permissions" };

// Session is request-scoped; never prerender the admin shell.
export const dynamic = "force-dynamic";

export default async function AdminPermissionsPage() {
  await guardAdminPage();
  return <PermissionsView />;
}
