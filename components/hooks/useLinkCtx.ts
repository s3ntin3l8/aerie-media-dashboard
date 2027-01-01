"use client";
// ============================================================
// AERIE — what links into the apps are built from (lib/media/links.ts)
// Reads only that much of each service, so a health check that changed
// redraws no title.
// ============================================================
import { useMemo } from "react";
import { useSnapshot } from "@/components/portal/DataProvider";
import { linkCtxFromServices, type MediaLinkCtx } from "@/lib/media/links";

export function useLinkCtx(): MediaLinkCtx {
  const services = useSnapshot((s) => (s.services ?? []).map(({ id, active, embeddable, scheme, host }) => ({ id, active, embeddable, scheme, host })));
  return useMemo(() => linkCtxFromServices(services), [services]);
}
