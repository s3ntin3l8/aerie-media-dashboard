import { guardPage } from "@/lib/auth/pageGuard";
import { Requests } from "@/components/views/Requests";

export default async function RequestsPage() {
  await guardPage("requests", "read");
  return <Requests />;
}
