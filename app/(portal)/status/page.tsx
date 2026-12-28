import { guardPage } from "@/lib/auth/pageGuard";
import { Status } from "@/components/views/Status";

export default async function StatusPage() {
  await guardPage("system", "write");
  return <Status />;
}
