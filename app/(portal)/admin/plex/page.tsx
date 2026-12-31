import { PlexView } from "@/components/views/admin/PlexView";
import { guardAdminPage } from "../guard";

// Session is request-scoped; never prerender the admin shell.
export const dynamic = "force-dynamic";

export default async function AdminPlexPage() {
  await guardAdminPage();
  return <PlexView />;
}
