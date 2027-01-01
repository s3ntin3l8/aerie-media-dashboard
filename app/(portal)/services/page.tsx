import type { Metadata } from "next";
import { guardPage } from "@/lib/auth/pageGuard";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "System" };

// /services is now part of /system.
// Keep this redirect so old bookmarks and back-buttons still work.
export default async function ServicesPage() {
  await guardPage("system", "write");
  redirect("/system");
}
