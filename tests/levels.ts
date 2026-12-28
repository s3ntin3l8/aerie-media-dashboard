import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

// What the seeded default group may do, for mocks of usePortal().
export const MEMBER_LEVELS: SectionLevels = { ...NO_LEVELS, requests: "write", library: "read", system: "read" };

export const levelsFor = (role: string): SectionLevels =>
  role === "admin" ? { ...ADMIN_LEVELS } : role === "guest" ? { ...NO_LEVELS } : { ...MEMBER_LEVELS };
