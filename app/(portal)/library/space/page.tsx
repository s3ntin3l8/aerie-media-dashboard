// "Free up space" — one view for desktop and phone. The open tab is `?tab=`.
export const dynamic = "force-dynamic";

import { Space } from "@/components/views/Space";
import { guardPage } from "@/lib/auth/pageGuard";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getSnapshotFast } from "@/lib/data/snapshot";
import { spaceDisks } from "@/lib/data/spaceDisks";
import "@/styles/space.css";

export default async function SpacePage() {
  const user = await guardPage("library", "write");
  const [{ snapshot }, sees] = await Promise.all([getSnapshotFast(), getServiceAccess(user)]);
  return <Space disks={spaceDisks(snapshot, sees)} />;
}
