import { guardPage } from "@/lib/auth/pageGuard";
import { redirect } from "next/navigation";

// /status became /system. The redirect keeps old bookmarks working; /status/simple stays.
export default async function StatusPage() {
  await guardPage("system", "write");
  redirect("/system");
}
