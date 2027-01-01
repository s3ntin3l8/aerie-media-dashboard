"use client";
// ============================================================
// AERIE — the problem list for the person looking (lib/systemProblems.ts)
// Both the System page and the top bar read it through this hook, so
// their numbers can't disagree. What this person dismissed is left out
// of `problems`; `all` is the real state.
// ============================================================
import { useMemo } from "react";
import { useSnapshot } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { splitDismissed, type Dismissal } from "@/lib/dismissals";
import { systemDisks, systemProblems, systemSummary } from "@/lib/systemProblems";

const NONE: readonly Dismissal[] = [];

export function useSystemProblems() {
  const { dismissed: stored = NONE } = usePortal();
  // Not the metrics themselves: they move with every reading, the disks hardly ever.
  const disks = useSnapshot((s) => systemDisks(s.metrics ?? null, s.storage ?? []));
  const arrHealth = useSnapshot((s) => s.arrHealth);
  // Visibility only: `system` write sees every service it was sent, infrastructure included.
  const services = useVisibleServices("bare");
  return useMemo(() => {
    const all = systemProblems({ services, disks, arrHealth: arrHealth ?? [] });
    const { problems, dismissed } = splitDismissed(all, stored);
    return { services, disks, all, problems, dismissed, summary: systemSummary(problems, services) };
  }, [services, disks, arrHealth, stored]);
}
