// "Free up space" — one view for desktop and phone. The open tab is `?tab=`.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { DiskForecast } from "@/components/status/DiskForecast";
import { Space } from "@/components/views/Space";
import { guardPage } from "@/lib/auth/pageGuard";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { diskForecasts } from "@/lib/data/diskForecast";
import { getSnapshotFast } from "@/lib/data/snapshot";
import { spaceDisks } from "@/lib/data/spaceDisks";
import "@/styles/space.css";

export const metadata: Metadata = { title: "Free up space" };

export default async function SpacePage() {
  const user = await guardPage("library", "write");
  const [{ snapshot }, sees] = await Promise.all([getSnapshotFast(), getServiceAccess(user)]);
  const disks = spaceDisks(snapshot, sees);
  // Worded here, not read from the snapshot: that has no disks without `system` write.
  const [line] = await diskForecasts(disks.slice(0, 1)).catch(() => []);
  return <Space disks={disks} forecast={line && <DiskForecast disk={disks[0]} text={line.text} />} />;
}
