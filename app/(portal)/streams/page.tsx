// Live streams — desktop renders a full-width now-playing panel;
// on mobile, MobilePortal intercepts this pathname and renders MobileStreams.
export const dynamic = "force-dynamic";

import { guardPage } from "@/lib/auth/pageGuard";
import { Streams } from "@/components/views/Streams";

export default async function StreamsPage() {
  await guardPage("streams", "read");
  return <Streams />;
}
