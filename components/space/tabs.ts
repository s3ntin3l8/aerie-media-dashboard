// The tabs of "Free up space", in the order shown. A new tab is one line
// here and one component file in this folder.
import { OptimizeTab } from "@/components/space/OptimizeTab";
import type { SpaceTab } from "@/components/space/SpaceTabs";

export const SPACE_TABS: readonly SpaceTab[] = [
  { id: "optimize", label: "Optimize files", icon: "compress", Component: OptimizeTab },
];
