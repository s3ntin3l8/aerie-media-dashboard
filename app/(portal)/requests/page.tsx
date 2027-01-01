import type { Metadata } from "next";
import { guardPageAny } from "@/lib/auth/pageGuard";
import { REQUESTS_ACCESS } from "@/lib/nav";
import { RequestsScreen } from "@/components/views/requests/RequestsScreen";
import "@/styles/discover.css";
import "@/styles/my-requests.css";

export const metadata: Metadata = { title: "Requests" };

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  await guardPageAny(REQUESTS_ACCESS);
  const { view } = await searchParams;
  return <RequestsScreen view={view === "yours" || view === "earlier" ? view : "waiting"} />;
}
