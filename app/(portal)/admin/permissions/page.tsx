import { PermissionsView } from "@/components/views/admin/PermissionsView";
import { guardAdminPage } from "../guard";

// Session is request-scoped; never prerender the admin shell.
export const dynamic = "force-dynamic";

export default async function AdminPermissionsPage() {
  await guardAdminPage();
  return <PermissionsView />;
}
