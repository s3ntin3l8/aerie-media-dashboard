import { redirect } from "next/navigation";
import { guardAdminPage } from "../guard";

export const dynamic = "force-dynamic";

/** Plex maintenance is a tab of Plex's page now. */
export default async function AdminPlexPage() {
  await guardAdminPage();
  redirect("/admin/services/plex");
}
