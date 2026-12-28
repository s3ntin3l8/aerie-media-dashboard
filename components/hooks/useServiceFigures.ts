"use client";
import { usePortal } from "@/components/portal/PortalProvider";
import { atLeast } from "@/lib/auth/sections";

/** True when this person gets a service's uptime, response time, beats and version
 *  (`system` write). Without it those arrive empty, so they aren't drawn at all. */
export function useServiceFigures(): boolean {
  return atLeast(usePortal().levels, "system", "write");
}
