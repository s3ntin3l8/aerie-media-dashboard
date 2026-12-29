"use client";
// ============================================================
// AERIE — approve and decline, wherever a request can be decided
// (the inbox and the dashboard panel). Declining opens
// DeclineDialog for the reason; the server checks everything.
// ============================================================
import { useCallback, useRef, useState } from "react";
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
  const [toast, setToast] = useState<string | null>(null);
  // State arrives a render late: this stops a second tap at once.
  const sending = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const decide = useCallback(
    async (id: string, action: "approve" | "decline", reason?: string): Promise<ReviewResult | null> => {
      if (sending.current) return null;
      sending.current = true;
      setBusy(id);
      const result = await reviewRequest(id, action, reason).catch(() => UNSENT);
      sending.current = false;
      setBusy(null);
      // A refused decline stays in its dialog, which shows why.
      if (result.ok || result.decided || action === "approve") {
        setDeclining(null);
        setToast(result.message);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setToast(null), 4000);
      }
      if (result.ok || result.decided) {
        onChanged?.();
        refresh();
      }
      return result;
    },
    [onChanged, refresh],
  );

  return { decide, declining, setDeclining, busy, toast };
}

export type Decisions = ReturnType<typeof useDecisions>;
