import type { Metadata } from "next";
import { guardPage } from "@/lib/auth/pageGuard";
import { SystemView } from "@/components/views/system/SystemView";

export const metadata: Metadata = { title: "System" };

export default async function SystemPage() {
  await guardPage("system", "write");
  return <SystemView />;
}
