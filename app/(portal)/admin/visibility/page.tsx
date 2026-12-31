import { redirect } from "next/navigation";
import { guardAdminPage } from "../guard";

export const dynamic = "force-dynamic";

// Which apps a group sees is chosen on Permissions now.
export default async function AdminVisibilityPage() {
  await guardAdminPage();
  redirect("/admin/permissions");
}
