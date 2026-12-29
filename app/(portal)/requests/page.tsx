import { guardPage } from "@/lib/auth/pageGuard";
import { RequestsScreen } from "@/components/views/requests/RequestsScreen";
import "@/styles/discover.css";
import "@/styles/my-requests.css";

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  await guardPage("requests", "read");
  return <RequestsScreen yours={(await searchParams).view === "yours"} />;
}
