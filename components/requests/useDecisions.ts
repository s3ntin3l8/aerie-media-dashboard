"use client";
// ============================================================
// AERIE — approve and decline, wherever a request can be decided
// (the inbox and the dashboard panel). Declining opens
// DeclineDialog for the reason; the server checks everything.
// ============================================================
import { useCallback, useRef, useState } from "react";
import { useMessage } from "@/components/portal/MessageProvider";
import { useRefresh } from "@/components/portal/DataProvider";
import { reviewRequest, type ReviewResult } from "@/app/(portal)/requests/actions";

export interface DecisionTarget {
  id: string;
  title: string;
  requesterName?: string;
}

const UNSENT: ReviewResult = { ok: false, message: "That couldn’t be sent. Please try again." };

export function useDecisions(onChanged?: () => void) {
  const refresh = useRefresh();
  const [declining, setDeclining] = useState<DecisionTarget | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Which of the two was pressed.
  const [doing, setDoing] = useState<"approve" | "decline" | null>(null);
  const { show } = useMessage();
  // State arrives a render late: this stops a second tap at once.
  const sending = useRef(false);

  const decide = useCallback(
    async (id: string, action: "approve" | "decline", reason?: string): Promise<ReviewResult | null> => {
      if (sending.current) return null;
      sending.current = true;
      setBusy(id);
      setDoing(action);
      const result = await reviewRequest(id, action, reason).catch(() => UNSENT);
      sending.current = false;
      setBusy(null);
      setDoing(null);
      // A refused decline stays in its dialog, which shows why.
      if (result.ok || result.decided || action === "approve") {
        setDeclining(null);
        show({ text: result.message, tone: result.ok ? "ok" : "failed" });
      }
      if (result.ok || result.decided) {
        onChanged?.();
        refresh();
      }
      return result;
    },
    [onChanged, refresh, show],
  );

  return { decide, declining, setDeclining, busy, doing };
}

type Made = ReturnType<typeof useDecisions>;
export type Decisions = Omit<Made, "doing"> & Partial<Pick<Made, "doing">>;
