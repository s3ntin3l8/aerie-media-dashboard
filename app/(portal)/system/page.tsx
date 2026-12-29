import { guardPage } from "@/lib/auth/pageGuard";
import { SystemView } from "@/components/views/system/SystemView";

export default async function SystemPage() {
  await guardPage("system", "write");
  return <SystemView />;
}
