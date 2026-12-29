"use client";
// ============================================================
// AERIE — the problem list for the person looking (lib/systemProblems.ts)
// Both the System page and the top bar read it through this hook, so
// their numbers can't disagree.
// ============================================================
import { useMemo } from "react";
import { useData } from "@/components/portal/DataProvider";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { systemDisks, systemProblems, systemSummary } from "@/lib/systemProblems";

export function useSystemProblems() {
  const { metrics, storage, arrHealth } = useData();
  // Visibility only: `system` write sees every service it was sent, infrastructure included.
  const services = useVisibleServices("bare");
  return useMemo(() => {
    const disks = systemDisks(metrics ?? null, storage ?? []);
    const problems = systemProblems({ services, disks, arrHealth: arrHealth ?? [] });
    return { services, disks, problems, summary: systemSummary(problems, services) };
  }, [services, metrics, storage, arrHealth]);
}
