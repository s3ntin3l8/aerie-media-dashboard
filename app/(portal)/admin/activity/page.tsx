import { ActivityView } from "@/components/views/admin/ActivityView";
import { guardAdminPage } from "../guard";

// Session is request-scoped; never prerender the admin shell.
export const dynamic = "force-dynamic";

export default async function AdminActivityPage() {
  await guardAdminPage();
  return <ActivityView />;
}
