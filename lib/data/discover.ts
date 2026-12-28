// ============================================================
// AERIE — search results as a non-admin may get them
// ============================================================
import "server-only";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { hiddenServices, neutralArtwork, withoutHiddenLinks } from "@/lib/data/redact";
import type { AppUser, DiscoverItem } from "@/lib/types";

export async function discoverForMember(items: DiscoverItem[], user: Pick<AppUser, "role" | "groups">): Promise<DiscoverItem[]> {
  const [sees, configs] = await Promise.all([getServiceAccess(user), getServiceConfigs()]);
  const hidden = hiddenServices(configs, sees);
  return neutralArtwork(items.map((item) => withoutHiddenLinks(item, hidden)));
}
