"use client";
// ============================================================
// AERIE — the problem list for the person looking (lib/systemProblems.ts)
// Both the System page and the top bar read it through this hook, so
// their numbers can't disagree. What this person dismissed is left out
// of `problems`; `all` is the real state.
// ============================================================
import { useMemo } from "react";
import { useData } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { splitDismissed, type Dismissal } from "@/lib/dismissals";
import { systemDisks, systemProblems, systemSummary } from "@/lib/systemProblems";

const NONE: readonly Dismissal[] = [];

export function useSystemProblems() {
  const { dismissed: stored = NONE } = usePortal();
  const { metrics, storage, arrHealth } = useData();
  // Visibility only: `system` write sees every service it was sent, infrastructure included.
  const services = useVisibleServices("bare");
  return useMemo(() => {
    const disks = systemDisks(metrics ?? null, storage ?? []);
    const all = systemProblems({ services, disks, arrHealth: arrHealth ?? [] });
    const { problems, dismissed } = splitDismissed(all, stored);
    return { services, disks, all, problems, dismissed, summary: systemSummary(problems, services) };
  }, [services, metrics, storage, arrHealth, stored]);
}
