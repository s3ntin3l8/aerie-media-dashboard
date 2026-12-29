import { guardPageAny } from "@/lib/auth/pageGuard";
import { REQUESTS_ACCESS } from "@/lib/nav";
import { RequestsScreen } from "@/components/views/requests/RequestsScreen";
import "@/styles/discover.css";
import "@/styles/my-requests.css";

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  await guardPageAny(REQUESTS_ACCESS);
  return <RequestsScreen yours={(await searchParams).view === "yours"} />;
}
