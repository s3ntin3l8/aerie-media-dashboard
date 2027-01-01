import type { Metadata } from "next";
import { PeopleView } from "@/components/views/admin/PeopleView";
import { guardAdminPage } from "../guard";

export const metadata: Metadata = { title: "Settings: People" };

// Session is request-scoped; never prerender the admin shell.
export const dynamic = "force-dynamic";

export default async function AdminPeoplePage() {
  await guardAdminPage();
  return <PeopleView />;
}
