import { VisibilityView } from "@/components/views/admin/VisibilityView";
import { guardAdminPage } from "../guard";

// Session is request-scoped; never prerender the admin shell.
export const dynamic = "force-dynamic";

export default async function AdminVisibilityPage() {
  await guardAdminPage();
  return <VisibilityView />;
}
