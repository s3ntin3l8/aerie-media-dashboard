// Who's watching — one view for desktop and phone.
export const dynamic = "force-dynamic";

import { guardPage } from "@/lib/auth/pageGuard";
import { Streams } from "@/components/views/Streams";

export default async function StreamsPage() {
  await guardPage("streams", "read");
  return <Streams />;
}
