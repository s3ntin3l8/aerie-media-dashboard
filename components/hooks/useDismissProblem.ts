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

  /** False: it didn't work, and everything is as before. */
  const save = async (change: DismissalChange, action: () => Promise<void>, failed: string): Promise<boolean> => {
    holdDismissal(change);
    try {
      await action();
    } catch {
      settleDismissal(change, false);
      show({ text: failed, tone: "failed" });
      return false;
    }
    settleDismissal(change, true);
    // Also ends a poll that read the list before this was saved.
    refresh();
    return true;
  };

  const restore = (key: string, title: string) =>
    save({ key, entry: null }, () => restoreProblem(key), `Couldn’t show “${title}” again. Try again.`);

  const dismiss = async (p: Problem) => {
    const { key, tone, line: title } = p;
    const saved = await save({ key, entry: { key, tone, title, at: new Date().toISOString() } }, () => dismissProblem({ key, tone, title }), `Couldn’t dismiss “${title}”. Try again.`);
    // Only now: an Undo that overtakes the saving would be lost.
    if (saved) show({ text: "Dismissed", tone: "ok", action: { label: "Undo", run: () => void restore(key, title) } });
    return saved;
  };

  return { dismiss, restore };
}
