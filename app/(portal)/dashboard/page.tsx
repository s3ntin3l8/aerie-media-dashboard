import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Home } from "@/components/views/Home";
import { getSessionUser } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard" };

// The widget dashboard, for admins only. It seeds itself from the per-user dashboards store,
// which the portal layout fetches once and exposes via PortalProvider (so the mobile
// dashboard shares the same seed).
export default async function DashboardPage() {
  if ((await getSessionUser()).role !== "admin") notFound();
  return <Home />;
}
