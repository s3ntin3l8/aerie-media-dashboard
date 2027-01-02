import type { Metadata } from "next";
import { guardPageAny } from "@/lib/auth/pageGuard";
import { REQUESTS_ACCESS } from "@/lib/nav";
import { earlierStatusOf } from "@/lib/media/earlierTypes";
import { RequestsScreen } from "@/components/views/requests/RequestsScreen";
import "@/styles/discover.css";
import "@/styles/my-requests.css";

export const metadata: Metadata = { title: "Requests" };

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ view?: string | string[]; status?: string | string[] }> }) {
  await guardPageAny(REQUESTS_ACCESS);
  const { view, status } = await searchParams;
  // "earlier" is what "Everyone" was called; old links still open it.
  const name = view === "everyone" || view === "earlier" ? "everyone" : view === "yours" ? "yours" : "decide";
  return <RequestsScreen view={name} status={earlierStatusOf(status)} />;
}
