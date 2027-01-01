"use client";
// ============================================================
// AERIE — dismiss a problem on System, and show it again
// Both happen at once and are taken back when saving fails.
// ============================================================
import { dismissProblem, restoreProblem } from "@/app/(portal)/system/actions";
import { useRefresh } from "@/components/portal/DataProvider";
import { useMessage } from "@/components/portal/MessageProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import type { DismissalChange } from "@/components/portal/heldDismissals";
import type { Problem } from "@/lib/systemProblems";

export function useDismissProblem() {
  const { holdDismissal, settleDismissal } = usePortal();
  const refresh = useRefresh();
  const { show } = useMessage();

  const save = async (change: DismissalChange, action: () => Promise<void>, failed: string) => {
    holdDismissal(change);
    try {
      await action();
    } catch {
      settleDismissal(change, false);
      show({ text: failed, tone: "failed" });
      return;
    }
    settleDismissal(change, true);
    // Also ends a poll that read the list before this was saved.
    refresh();
  };

  const restore = (key: string, title: string) =>
    save({ key, entry: null }, () => restoreProblem(key), `Couldn’t show “${title}” again. Try again.`);

  const dismiss = (p: Problem) => {
    const { key, tone, line: title } = p;
    void save({ key, entry: { key, tone, title, at: new Date().toISOString() } }, () => dismissProblem({ key, tone, title }), `Couldn’t dismiss “${title}”. Try again.`);
    show({ text: "Dismissed", tone: "ok", action: { label: "Undo", run: () => void restore(key, title) } });
  };

  return { dismiss, restore };
}
