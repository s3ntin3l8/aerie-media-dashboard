// Downloads — one view for desktop and phone.
export const dynamic = "force-dynamic";

import { guardPage } from "@/lib/auth/pageGuard";
import { Downloads } from "@/components/views/Downloads";
import "@/styles/downloads.css";

export default async function DownloadsPage() {
  await guardPage("downloads", "read");
  return <Downloads />;
}
