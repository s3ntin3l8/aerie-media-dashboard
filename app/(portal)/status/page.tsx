import type { Metadata } from "next";
import { guardPage } from "@/lib/auth/pageGuard";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "System" };

// /status became /system. The redirect keeps old bookmarks working; /status/simple stays.
export default async function StatusPage() {
  await guardPage("system", "write");
  redirect("/system");
}
