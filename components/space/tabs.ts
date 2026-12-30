// The tabs of "Free up space", in the order shown. A new tab is one line
// here and one component file in this folder.
import { OptimizeTab } from "@/components/space/OptimizeTab";
import { PeopleTab } from "@/components/space/PeopleTab";
import type { SpaceTab } from "@/components/space/SpaceTabs";
import { UnwatchedTab } from "@/components/space/UnwatchedTab";

export const SPACE_TABS: readonly SpaceTab[] = [
  { id: "optimize", label: "Optimize files", icon: "compress", Component: OptimizeTab },
  { id: "unwatched", label: "Not watched for long", icon: "delete", Component: UnwatchedTab },
  { id: "people", label: "By person", icon: "group", requires: [{ section: "approvals", level: "read" }], Component: PeopleTab },
];
