// Who's watching — one view for desktop and phone.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { guardPage } from "@/lib/auth/pageGuard";
import { Streams } from "@/components/views/Streams";

export const metadata: Metadata = { title: "Who’s watching" };

export default async function StreamsPage() {
  await guardPage("streams", "read");
  return <Streams />;
}
